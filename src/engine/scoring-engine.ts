import type {
  GameScoreState,
  HitFeedbackEvent,
  HitJudgment,
  MeasurePerformance,
  NoteEvent,
  PerformanceRank,
  ScoreNote,
  SongDocument,
} from '@/types/music';

const MATCH_WINDOW_MS = 250;
const PERFECT_WINDOW_MS = 75;
const GOOD_WINDOW_MS = 165;
const OVERDRIVE_DURATION_MS = 8000;
const BASE_POINTS: Record<Exclude<HitJudgment, 'MISS'>, number> = {
  PERFECT: 100,
  GOOD: 70,
  OK: 30,
};

type LoopRange = { startMeasure: number; endMeasure: number } | null;

interface ScoringOptions {
  latencyOffsetMs?: number;
  loopRange?: LoopRange;
}

function pitchClassOf(midiNote: number): number {
  return ((Math.round(midiNote) % 12) + 12) % 12;
}

function baseMultiplierForStreak(streak: number): 1 | 2 | 3 | 4 {
  if (streak >= 30) return 4;
  if (streak >= 20) return 3;
  if (streak >= 10) return 2;
  return 1;
}

function effectiveMultiplierFor(
  base: 1 | 2 | 3 | 4,
  overdrive: boolean,
): 1 | 2 | 3 | 4 | 6 | 8 {
  if (!overdrive) {
    return base;
  }
  return (base * 2) as 2 | 4 | 6 | 8;
}

function judgmentForDelta(absDelta: number): Exclude<HitJudgment, 'MISS'> | null {
  if (absDelta <= PERFECT_WINDOW_MS) return 'PERFECT';
  if (absDelta <= GOOD_WINDOW_MS) return 'GOOD';
  if (absDelta <= MATCH_WINDOW_MS) return 'OK';
  return null;
}

function rankFor(accuracyPercent: number, missCount: number): PerformanceRank {
  if (accuracyPercent >= 97 && missCount === 0) return 'S+';
  if (accuracyPercent >= 92) return 'S';
  if (accuracyPercent >= 82) return 'A';
  if (accuracyPercent >= 70) return 'B';
  return 'C';
}

function emptyCounts(): Record<HitJudgment, number> {
  return { PERFECT: 0, GOOD: 0, OK: 0, MISS: 0 };
}

export class ScoringEngine {
  private song: SongDocument;
  private latencyOffsetMs: number;
  private loopRange: LoopRange;
  private playableNotes: ScoreNote[] = [];
  private evaluated = new Map<string, HitJudgment>();
  private score = 0;
  private streak = 0;
  private maxStreak = 0;
  private overdriveCharge = 0;
  private isOverdriveActive = false;
  private overdriveRemainingMs = 0;
  private counts = emptyCounts();
  private rockMeter = 60;
  private milestoneBanner: string | null = null;
  private lastAdvanceTimeMs: number | null = null;
  private feedbackSeq = 0;

  constructor(song: SongDocument, options?: ScoringOptions) {
    this.song = song;
    this.latencyOffsetMs = options?.latencyOffsetMs ?? 0;
    this.loopRange = options?.loopRange ?? null;
    this.rebuildPlayableNotes();
  }

  reset(song?: SongDocument, options?: ScoringOptions): void {
    if (song) {
      this.song = song;
    }
    if (options?.latencyOffsetMs !== undefined) {
      this.latencyOffsetMs = options.latencyOffsetMs;
    }
    if (options && 'loopRange' in options) {
      this.loopRange = options.loopRange ?? null;
    }
    this.evaluated.clear();
    this.score = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.overdriveCharge = 0;
    this.isOverdriveActive = false;
    this.overdriveRemainingMs = 0;
    this.counts = emptyCounts();
    this.rockMeter = 60;
    this.milestoneBanner = null;
    this.lastAdvanceTimeMs = null;
    this.feedbackSeq = 0;
    this.rebuildPlayableNotes();
  }

  setLatencyOffsetMs(ms: number): void {
    this.latencyOffsetMs = ms;
  }

  getExpectedNotesAt(currentSongTimeMs: number, windowMs = MATCH_WINDOW_MS): ScoreNote[] {
    return this.playableNotes.filter((note) => {
      if (this.evaluated.has(note.id)) {
        return false;
      }
      return Math.abs(note.startTimeMs - currentSongTimeMs) <= windowMs;
    });
  }

  handleNoteOn(event: NoteEvent, currentSongTimeMs: number): HitFeedbackEvent | null {
    const adjustedTimeMs = currentSongTimeMs - this.latencyOffsetMs;
    const match = this.findMatch(event, adjustedTimeMs);
    if (!match) {
      return null;
    }

    const deltaMs = adjustedTimeMs - match.startTimeMs;
    const judgment = judgmentForDelta(Math.abs(deltaMs));
    if (!judgment) {
      return null;
    }

    this.evaluated.set(match.id, judgment);
    this.counts[judgment] += 1;
    this.streak += 1;
    this.maxStreak = Math.max(this.maxStreak, this.streak);

    const baseMultiplier = baseMultiplierForStreak(this.streak);
    this.chargeOverdrive(match, judgment);
    const activatedNow = this.maybeAutoActivateOverdrive();
    const effectiveMultiplier = effectiveMultiplierFor(baseMultiplier, this.isOverdriveActive);
    const pointsAwarded = BASE_POINTS[judgment] * effectiveMultiplier;
    this.score += pointsAwarded;
    this.bumpRockMeter(judgment);
    this.updateMilestone(activatedNow);

    this.feedbackSeq += 1;
    return {
      id: `hit-${this.feedbackSeq}`,
      noteId: match.id,
      midiNote: match.midiNote,
      hand: match.hand,
      judgment,
      deltaMs,
      pointsAwarded,
      streakAfter: this.streak,
      multiplierAfter: effectiveMultiplier,
      isOverdriveHit: this.isOverdriveActive,
      timestampMs: event.timestampMs,
    };
  }

  advanceTime(currentSongTimeMs: number): HitFeedbackEvent[] {
    if (this.lastAdvanceTimeMs !== null && this.isOverdriveActive) {
      const delta = Math.max(0, currentSongTimeMs - this.lastAdvanceTimeMs);
      this.overdriveRemainingMs = Math.max(0, this.overdriveRemainingMs - delta);
      if (this.overdriveRemainingMs <= 0) {
        this.isOverdriveActive = false;
        this.overdriveRemainingMs = 0;
      }
    }
    this.lastAdvanceTimeMs = currentSongTimeMs;

    const misses: HitFeedbackEvent[] = [];
    for (const note of this.playableNotes) {
      if (this.evaluated.has(note.id)) {
        continue;
      }
      if (note.startTimeMs + MATCH_WINDOW_MS + this.latencyOffsetMs < currentSongTimeMs) {
        this.evaluated.set(note.id, 'MISS');
        this.counts.MISS += 1;
        this.streak = 0;
        this.rockMeter = Math.max(15, this.rockMeter - 4);
        this.feedbackSeq += 1;
        misses.push({
          id: `miss-${this.feedbackSeq}`,
          noteId: note.id,
          midiNote: note.midiNote,
          hand: note.hand,
          judgment: 'MISS',
          deltaMs: currentSongTimeMs - this.latencyOffsetMs - note.startTimeMs,
          pointsAwarded: 0,
          streakAfter: 0,
          multiplierAfter: effectiveMultiplierFor(1, this.isOverdriveActive),
          isOverdriveHit: this.isOverdriveActive,
          timestampMs: currentSongTimeMs,
        });
      }
    }

    if (
      this.playableNotes.length > 0 &&
      this.evaluated.size === this.playableNotes.length &&
      this.counts.MISS === 0
    ) {
      this.milestoneBanner = 'FULL COMBO!';
    }

    return misses;
  }

  activateOverdrive(): boolean {
    if (this.isOverdriveActive || this.overdriveCharge < 50) {
      return false;
    }
    this.startOverdrive();
    this.milestoneBanner = 'OVERDRIVE ATIVADO!';
    return true;
  }

  isNoteEvaluated(noteId: string): HitJudgment | undefined {
    return this.evaluated.get(noteId);
  }

  getState(): GameScoreState {
    const totalPlayableNotes = this.playableNotes.length;
    const totalNotesEvaluated = this.evaluated.size;
    const weighted =
      this.counts.PERFECT * 100 + this.counts.GOOD * 70 + this.counts.OK * 30;
    const accuracyPercent =
      totalPlayableNotes === 0 ? 0 : Math.min(100, weighted / totalPlayableNotes);
    const baseMultiplier = baseMultiplierForStreak(this.streak);

    return {
      score: this.score,
      streak: this.streak,
      maxStreak: this.maxStreak,
      baseMultiplier,
      effectiveMultiplier: effectiveMultiplierFor(baseMultiplier, this.isOverdriveActive),
      overdriveCharge: this.overdriveCharge,
      isOverdriveActive: this.isOverdriveActive,
      overdriveRemainingMs: this.overdriveRemainingMs,
      counts: { ...this.counts },
      totalNotesEvaluated,
      totalPlayableNotes,
      accuracyPercent,
      rockMeter: this.rockMeter,
      milestoneBanner: this.milestoneBanner,
      measureStats: this.buildMeasureStats(),
      rank: rankFor(accuracyPercent, this.counts.MISS),
    };
  }

  private rebuildPlayableNotes(): void {
    const range = this.loopRange;
    this.playableNotes = this.song.playableNotes.filter((note) => {
      if (!range) {
        return true;
      }
      return note.measureNumber >= range.startMeasure && note.measureNumber <= range.endMeasure;
    });
  }

  private findMatch(event: NoteEvent, adjustedTimeMs: number): ScoreNote | null {
    const exact = this.closestCandidate(
      adjustedTimeMs,
      (note) => note.midiNote === event.midiNote,
    );
    if (exact) {
      return exact;
    }
    if (event.source === 'mic') {
      const eventPc = event.pitchClass ?? pitchClassOf(event.midiNote);
      return this.closestCandidate(
        adjustedTimeMs,
        (note) => note.pitchClass === eventPc,
      );
    }
    return null;
  }

  private closestCandidate(
    adjustedTimeMs: number,
    predicate: (note: ScoreNote) => boolean,
  ): ScoreNote | null {
    let best: ScoreNote | null = null;
    let bestAbs = Number.POSITIVE_INFINITY;
    for (const note of this.playableNotes) {
      if (this.evaluated.has(note.id) || !predicate(note)) {
        continue;
      }
      const absDelta = Math.abs(adjustedTimeMs - note.startTimeMs);
      if (absDelta <= MATCH_WINDOW_MS && absDelta < bestAbs) {
        best = note;
        bestAbs = absDelta;
      }
    }
    return best;
  }

  private chargeOverdrive(note: ScoreNote, judgment: Exclude<HitJudgment, 'MISS'>): void {
    if (note.isStarPhrase) {
      this.overdriveCharge = Math.min(100, this.overdriveCharge + 10);
      return;
    }
    if (judgment === 'PERFECT' || judgment === 'GOOD') {
      this.overdriveCharge = Math.min(100, this.overdriveCharge + 2.5);
    }
  }

  private maybeAutoActivateOverdrive(): boolean {
    if (!this.isOverdriveActive && this.overdriveCharge >= 100) {
      this.startOverdrive();
      return true;
    }
    return false;
  }

  private startOverdrive(): void {
    this.isOverdriveActive = true;
    this.overdriveRemainingMs = OVERDRIVE_DURATION_MS;
    this.overdriveCharge = 0;
  }

  private bumpRockMeter(judgment: Exclude<HitJudgment, 'MISS'>): void {
    const delta = judgment === 'PERFECT' ? 3 : judgment === 'GOOD' ? 2 : 0.5;
    this.rockMeter = Math.min(100, this.rockMeter + delta);
  }

  private updateMilestone(activatedNow: boolean): void {
    if (this.streak === 10) {
      this.milestoneBanner = '10 NOTE STREAK!';
    } else if (this.streak === 25) {
      this.milestoneBanner = '25 STREAK — ON FIRE!';
    } else if (this.streak === 50) {
      this.milestoneBanner = '50 STREAK — LENDÁRIO!';
    }
    if (activatedNow) {
      this.milestoneBanner = 'OVERDRIVE ATIVADO!';
    }
  }

  private buildMeasureStats(): Record<number, MeasurePerformance> {
    const stats: Record<number, MeasurePerformance> = {};
    for (const note of this.playableNotes) {
      const current = stats[note.measureNumber] ?? {
        measureNumber: note.measureNumber,
        totalNotes: 0,
        hitNotes: 0,
        perfectNotes: 0,
        accuracyRatio: 0,
      };
      current.totalNotes += 1;
      const judgment = this.evaluated.get(note.id);
      if (judgment && judgment !== 'MISS') {
        current.hitNotes += 1;
      }
      if (judgment === 'PERFECT') {
        current.perfectNotes += 1;
      }
      current.accuracyRatio = current.totalNotes === 0 ? 0 : current.hitNotes / current.totalNotes;
      stats[note.measureNumber] = current;
    }
    return stats;
  }
}
