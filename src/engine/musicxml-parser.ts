import type {
  DifficultyLevel,
  DynamicMarking,
  HandTrack,
  KeyboardLayoutMode,
  ScoreNote,
  SongDocument,
  SongMeasure,
} from '@/types/music';
import { foldMidiToKeyboardRange } from './note-utils';

const STEP_TO_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

interface ParsedNote {
  midiNote: number;
  originalMidiNote: number;
  octaveFolded: boolean;
  pitchClass: number;
  hand: HandTrack;
  measureNumber: number;
  startDivisions: number;
  durationDivisions: number;
  startTimeMs: number;
  durationMs: number;
  velocity: number;
  staff: number | null;
  voice: string;
  tieStart: boolean;
  tieStop: boolean;
  dynamic?: DynamicMarking;
}

const DYNAMIC_MARK_MAP: Record<string, DynamicMarking> = {
  pp: 'p',
  p: 'p',
  mp: 'p',
  mf: 'mf',
  f: 'f',
  ff: 'f',
};

function localName(node: Element): string {
  return node.localName || node.tagName.replace(/^.*:/, '');
}

function childElements(parent: Element, name?: string): Element[] {
  const result: Element[] = [];
  for (const child of Array.from(parent.children)) {
    if (!name || localName(child) === name) {
      result.push(child);
    }
  }
  return result;
}

function firstChild(parent: Element, name: string): Element | null {
  return childElements(parent, name)[0] ?? null;
}

function textOf(parent: Element | null, name: string): string {
  if (!parent) {
    return '';
  }
  return firstChild(parent, name)?.textContent?.trim() ?? '';
}

function numberOf(parent: Element | null, name: string, fallback: number): number {
  const raw = textOf(parent, name);
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function hasChild(parent: Element, name: string): boolean {
  return firstChild(parent, name) !== null;
}

function pitchToMidi(pitchEl: Element): number | null {
  const step = textOf(pitchEl, 'step').toUpperCase();
  const octave = numberOf(pitchEl, 'octave', Number.NaN);
  if (!(step in STEP_TO_SEMITONE) || !Number.isFinite(octave)) {
    return null;
  }
  const alter = numberOf(pitchEl, 'alter', 0);
  return (octave + 1) * 12 + STEP_TO_SEMITONE[step] + alter;
}

function divisionsToMs(divisions: number, divisionsPerQuarter: number, bpm: number): number {
  if (divisionsPerQuarter <= 0 || bpm <= 0) {
    return 0;
  }
  return (divisions / divisionsPerQuarter) * (60000 / bpm);
}

function beatUnitToQuarterFactor(beatUnit: string): number {
  switch (beatUnit) {
    case 'whole':
      return 4;
    case 'half':
      return 2;
    case 'quarter':
      return 1;
    case 'eighth':
      return 0.5;
    case '16th':
      return 0.25;
    default:
      return 1;
  }
}

function readDynamicFromDirection(direction: Element): DynamicMarking | null {
  const directionTypes = childElements(direction, 'direction-type');
  const dynamicsNodes = [
    ...directionTypes.flatMap((el) => childElements(el, 'dynamics')),
    ...childElements(direction, 'dynamics'),
  ];

  for (const dynamics of dynamicsNodes) {
    for (const mark of Array.from(dynamics.children)) {
      const mapped = DYNAMIC_MARK_MAP[localName(mark).toLowerCase()];
      if (mapped) {
        return mapped;
      }
    }
  }
  return null;
}

function readTempoFromDirection(direction: Element, currentBpm: number): number {
  const sound = firstChild(direction, 'sound');
  const soundTempo = sound?.getAttribute('tempo');
  if (soundTempo) {
    const bpm = Number(soundTempo);
    if (Number.isFinite(bpm) && bpm > 0) {
      return bpm;
    }
  }

  const metronome = firstChild(firstChild(direction, 'direction-type') ?? direction, 'metronome')
    ?? childElements(direction, 'direction-type')
      .map((el) => firstChild(el, 'metronome'))
      .find((el): el is Element => el !== null)
    ?? null;

  if (metronome) {
    const perMinute = numberOf(metronome, 'per-minute', Number.NaN);
    if (Number.isFinite(perMinute) && perMinute > 0) {
      const beatUnit = textOf(metronome, 'beat-unit') || 'quarter';
      return perMinute * beatUnitToQuarterFactor(beatUnit);
    }
  }

  return currentBpm;
}

function assignHands(notes: ParsedNote[]): void {
  for (const note of notes) {
    if (note.staff === 1) {
      note.hand = 'right';
    } else if (note.staff === 2) {
      note.hand = 'left';
    } else {
      note.hand = note.midiNote >= 60 ? 'right' : 'left';
    }
  }
}

function mergeTies(notes: ParsedNote[]): ParsedNote[] {
  const openTies = new Map<string, ParsedNote>();
  const merged: ParsedNote[] = [];

  const sorted = [...notes].sort((a, b) => {
    if (a.startTimeMs !== b.startTimeMs) {
      return a.startTimeMs - b.startTimeMs;
    }
    return a.originalMidiNote - b.originalMidiNote;
  });

  for (const note of sorted) {
    const key = `${note.staff ?? 0}:${note.voice}:${note.originalMidiNote}`;
    if (note.tieStop && openTies.has(key)) {
      const start = openTies.get(key)!;
      start.durationDivisions += note.durationDivisions;
      start.durationMs += note.durationMs;
      start.tieStart = note.tieStart;
      if (!note.tieStart) {
        openTies.delete(key);
      }
      continue;
    }

    merged.push(note);
    if (note.tieStart) {
      openTies.set(key, note);
    }
  }

  return merged;
}

function toScoreNote(note: ParsedNote, index: number, isStarPhrase: boolean): ScoreNote {
  return {
    id: `n${index}-m${note.measureNumber}-${note.hand}-${note.midiNote}-${Math.round(note.startTimeMs)}`,
    midiNote: note.midiNote,
    originalMidiNote: note.originalMidiNote,
    octaveFolded: note.octaveFolded,
    pitchClass: note.pitchClass,
    hand: note.hand,
    measureNumber: note.measureNumber,
    startTimeMs: note.startTimeMs,
    durationMs: note.durationMs,
    velocity: note.velocity,
    isStarPhrase,
    ...(note.dynamic ? { dynamic: note.dynamic } : {}),
  };
}

function splitByLevel(
  notes: ScoreNote[],
  level: DifficultyLevel,
): { playableNotes: ScoreNote[]; backingNotes: ScoreNote[] } {
  if (level === 4) {
    return { playableNotes: notes, backingNotes: [] };
  }

  if (level === 2) {
    return {
      playableNotes: notes.filter((note) => note.hand === 'right'),
      backingNotes: notes.filter((note) => note.hand === 'left'),
    };
  }

  if (level === 3) {
    const firstLeftByMeasure = new Map<number, ScoreNote>();
    const leftNotes = notes
      .filter((note) => note.hand === 'left')
      .sort((a, b) => a.startTimeMs - b.startTimeMs || a.midiNote - b.midiNote);

    for (const note of leftNotes) {
      if (!firstLeftByMeasure.has(note.measureNumber)) {
        firstLeftByMeasure.set(note.measureNumber, note);
      }
    }

    const playableIds = new Set<string>();
    for (const note of notes) {
      if (note.hand === 'right') {
        playableIds.add(note.id);
      }
    }
    for (const note of firstLeftByMeasure.values()) {
      playableIds.add(note.id);
    }

    return {
      playableNotes: notes.filter((note) => playableIds.has(note.id)),
      backingNotes: notes.filter((note) => !playableIds.has(note.id)),
    };
  }

  const highestRightByOnset = new Map<string, ScoreNote>();
  for (const note of notes) {
    if (note.hand !== 'right') {
      continue;
    }
    const key = `${note.measureNumber}:${Math.round(note.startTimeMs)}`;
    const current = highestRightByOnset.get(key);
    if (!current || note.midiNote > current.midiNote) {
      highestRightByOnset.set(key, note);
    }
  }

  const playableIds = new Set([...highestRightByOnset.values()].map((note) => note.id));
  return {
    playableNotes: notes.filter((note) => playableIds.has(note.id)),
    backingNotes: notes.filter((note) => !playableIds.has(note.id)),
  };
}

export function parseMusicXmlToSong(
  xmlText: string,
  options: {
    id: string;
    level: DifficultyLevel;
    layout?: KeyboardLayoutMode;
    subtitleOverride?: string;
  },
): SongDocument {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Invalid MusicXML document.');
  }

  const score = doc.documentElement;
  const layout = options.layout ?? '61-key';

  const workTitle = doc.getElementsByTagName('work-title')[0]?.textContent?.trim() ?? '';
  const movementTitle = doc.getElementsByTagName('movement-title')[0]?.textContent?.trim() ?? '';
  const title = workTitle || movementTitle || 'Untitled';

  let divisionsPerQuarter = 1;
  let bpm = 120;
  let beats = 4;
  let beatType = 4;
  let elapsedMs = 0;
  let measureIndex = 0;

  const parsedNotes: ParsedNote[] = [];
  const measures: SongMeasure[] = [];

  const parts = Array.from(doc.getElementsByTagName('part'));
  const partList = parts.length > 0 ? parts : childElements(score, 'part');

  for (const part of partList) {
    let cursorDivisions = 0;
    let lastNoteStartDivisions = 0;
    elapsedMs = 0;
    measureIndex = 0;
    divisionsPerQuarter = 1;
    bpm = 120;
    beats = 4;
    beatType = 4;
    const activeDynamicByStaff = new Map<number, DynamicMarking>();
    let globalDynamic: DynamicMarking | undefined;

    const measureEls = childElements(part, 'measure');
    for (const measureEl of measureEls) {
      measureIndex += 1;
      const measureNumber = Number(measureEl.getAttribute('number')) || measureIndex;
      const measureStartMs = elapsedMs;
      cursorDivisions = 0;
      lastNoteStartDivisions = 0;
      let measureLengthDivisions = 0;

      for (const node of childElements(measureEl)) {
        const name = localName(node);

        if (name === 'attributes') {
          const divisions = numberOf(node, 'divisions', Number.NaN);
          if (Number.isFinite(divisions) && divisions > 0) {
            divisionsPerQuarter = divisions;
          }
          const time = firstChild(node, 'time');
          if (time) {
            beats = numberOf(time, 'beats', beats);
            beatType = numberOf(time, 'beat-type', beatType);
          }
          continue;
        }

        if (name === 'direction') {
          bpm = readTempoFromDirection(node, bpm);
          const sound = firstChild(node, 'sound');
          const soundTempo = sound?.getAttribute('tempo');
          if (soundTempo) {
            const nextBpm = Number(soundTempo);
            if (Number.isFinite(nextBpm) && nextBpm > 0) {
              bpm = nextBpm;
            }
          }
          const dynamic = readDynamicFromDirection(node);
          if (dynamic) {
            const staffText = textOf(node, 'staff');
            const staff = staffText ? Number(staffText) : Number.NaN;
            if (Number.isFinite(staff) && staff > 0) {
              activeDynamicByStaff.set(staff, dynamic);
            } else {
              globalDynamic = dynamic;
            }
          }
          continue;
        }

        if (name === 'sound') {
          const soundTempo = node.getAttribute('tempo');
          if (soundTempo) {
            const nextBpm = Number(soundTempo);
            if (Number.isFinite(nextBpm) && nextBpm > 0) {
              bpm = nextBpm;
            }
          }
          continue;
        }

        if (name === 'backup') {
          const duration = numberOf(node, 'duration', 0);
          cursorDivisions = Math.max(0, cursorDivisions - duration);
          continue;
        }

        if (name === 'forward') {
          const duration = numberOf(node, 'duration', 0);
          cursorDivisions += duration;
          measureLengthDivisions = Math.max(measureLengthDivisions, cursorDivisions);
          continue;
        }

        if (name !== 'note') {
          continue;
        }

        if (hasChild(node, 'grace')) {
          continue;
        }

        const durationDivisions = numberOf(node, 'duration', 0);
        const isChord = hasChild(node, 'chord');
        const isRest = hasChild(node, 'rest');
        const startDivisions = isChord ? lastNoteStartDivisions : cursorDivisions;

        if (!isChord) {
          lastNoteStartDivisions = cursorDivisions;
        }

        if (!isRest) {
          const pitchEl = firstChild(node, 'pitch');
          const rawMidi = pitchEl ? pitchToMidi(pitchEl) : null;
          if (rawMidi !== null && durationDivisions > 0) {
            const folded = foldMidiToKeyboardRange(rawMidi, layout);
            const staffText = textOf(node, 'staff');
            const staff = staffText ? Number(staffText) : null;
            const resolvedStaff = Number.isFinite(staff) ? staff : null;
            const voice = textOf(node, 'voice') || '1';
            const ties = childElements(node, 'tie');
            const notations = firstChild(node, 'notations');
            const tied = notations ? childElements(notations, 'tied') : [];
            const tieStart =
              ties.some((tie) => tie.getAttribute('type') === 'start') ||
              tied.some((tie) => tie.getAttribute('type') === 'start');
            const tieStop =
              ties.some((tie) => tie.getAttribute('type') === 'stop') ||
              tied.some((tie) => tie.getAttribute('type') === 'stop');

            parsedNotes.push({
              midiNote: folded.midiNote,
              originalMidiNote: rawMidi,
              octaveFolded: folded.folded,
              pitchClass: ((folded.midiNote % 12) + 12) % 12,
              hand: 'right',
              measureNumber,
              startDivisions,
              durationDivisions,
              startTimeMs: measureStartMs + divisionsToMs(startDivisions, divisionsPerQuarter, bpm),
              durationMs: divisionsToMs(durationDivisions, divisionsPerQuarter, bpm),
              velocity: 0.78,
              staff: resolvedStaff,
              voice,
              tieStart,
              tieStop,
              dynamic:
                (resolvedStaff !== null ? activeDynamicByStaff.get(resolvedStaff) : undefined) ??
                globalDynamic,
            });
          }
        }

        if (!isChord) {
          cursorDivisions += durationDivisions;
          measureLengthDivisions = Math.max(measureLengthDivisions, cursorDivisions);
        } else {
          measureLengthDivisions = Math.max(
            measureLengthDivisions,
            startDivisions + durationDivisions,
          );
        }
      }

      const expectedMeasureDivisions = divisionsPerQuarter * beats * (4 / beatType);
      const isImplicitMeasure = measureEl.getAttribute('implicit') === 'yes';
      const lengthDivisions = isImplicitMeasure
        ? measureLengthDivisions > 0
          ? measureLengthDivisions
          : expectedMeasureDivisions
        : Math.max(measureLengthDivisions, expectedMeasureDivisions);
      const measureDurationMs = divisionsToMs(lengthDivisions, divisionsPerQuarter, bpm);
      const measureEndMs = measureStartMs + measureDurationMs;

      if (part === partList[0]) {
        measures.push({
          number: measureNumber,
          startTimeMs: measureStartMs,
          endTimeMs: measureEndMs,
        });
      }

      elapsedMs = measureEndMs;
    }
  }

  assignHands(parsedNotes);
  const merged = mergeTies(parsedNotes);

  const scoreNotes = merged
    .sort((a, b) => a.startTimeMs - b.startTimeMs || b.midiNote - a.midiNote)
    .map((note, index) => toScoreNote(note, index, note.measureNumber % 4 === 3));

  const { playableNotes, backingNotes } = splitByLevel(scoreNotes, options.level);
  const lastMeasureEnd = measures.at(-1)?.endTimeMs ?? 0;
  const lastNoteEnd = scoreNotes.reduce(
    (max, note) => Math.max(max, note.startTimeMs + note.durationMs),
    0,
  );

  return {
    id: options.id,
    title,
    subtitle: options.subtitleOverride ?? '',
    bpm,
    timeSignature: { beats, beatType },
    durationMs: Math.max(lastMeasureEnd, lastNoteEnd),
    measures,
    playableNotes,
    backingNotes,
    rawMusicXml: xmlText,
  };
}
