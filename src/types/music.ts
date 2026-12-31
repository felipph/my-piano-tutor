export type NoteNotationMode = 'cde' | 'doremi';

export type VisualThemeMode = 'arcade' | 'zen';

export type KeyboardLayoutMode = '61-key' | '88-key';

export type DifficultyLevel = 1 | 2 | 3 | 4;

export type HandTrack = 'right' | 'left';

export type InputSourceType = 'mic' | 'usb-midi' | 'ble-midi' | 'virtual';

export type HitJudgment = 'PERFECT' | 'GOOD' | 'OK' | 'MISS';

export type PerformanceRank = 'S+' | 'S' | 'A' | 'B' | 'C';

export type PracticePlayMode = 'performance' | 'explorer';

export type AudioGuideMode = 'guide-and-backing' | 'backing-only' | 'muted';

export type ReadingAidMode = 'off' | 'ledger-only' | 'all';

export type DynamicMarking = 'p' | 'mf' | 'f';

export type PlayerAvatarId =
  | 'ocarina-hero'
  | 'electric-maestro'
  | 'cyber-synth'
  | 'star-dragon';

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  transport: 'usb-midi' | 'ble-midi';
}

export interface SensoryPreferences {
  notationMode: NoteNotationMode;
  themeMode: VisualThemeMode;
  keyboardLayout: KeyboardLayoutMode;
  readingAidMode: ReadingAidMode;
  practiceMode: PracticePlayMode;
  audioGuideMode?: AudioGuideMode;
  synthMuted: boolean;
  metronomeEnabled: boolean;
}

export interface OnlineSongSearchResult {
  id: string;
  title: string;
  source: 'bitmidi' | 'archive';
  format: 'midi' | 'musicxml' | 'mxl';
  downloadTarget: string;
  plays?: number;
  creator?: string;
}

export type TrackInstrument = 'piano' | 'drums' | 'guitar' | 'bass';

/** Beats divisor: 1 = 1/4 (quarter), 2 = 1/8 (eighth), 4 = 1/16 (sixteenth) */
export type GridSubdivision = 1 | 2 | 4;

export interface CompositionNote {
  id: string;
  midiNote: number; // 36..96 (Revas KB-330) or GM drum note when instrument === 'drums'
  startBeat: number; // 0-based quarter-note beats (continuous float for raw live timing)
  durationBeats: number; // quarter-note beats (> 0)
  velocity: number; // 0.0..1.0
}

export interface CompositionTrack {
  id: string;
  name: string;
  instrument: TrackInstrument;
  color: string;
  /** Optional explicit piano staff (1 = Right Hand Treble, 2 = Left Hand Bass) preserved on forked songs */
  staff?: 1 | 2;
  volume: number; // 0.0..1.0
  muted: boolean;
  solo: boolean;
  notes: CompositionNote[];
}

export interface CompositionDocument {
  id: string;
  profileId: string;
  title: string;
  forkedFrom?: {
    songId: string;
    title: string;
  };
  bpm: number; // 50..180
  timeSignature: { beats: number; beatType: number }; // 4/4, 3/4, 6/8
  measureCount: number; // minimum 8; auto-expands during live recording
  gridSubdivision: GridSubdivision;
  tracks: CompositionTrack[];
  createdAt: number;
  updatedAt: number;
}

export interface PlayerProfile {
  id: string;
  name: string;
  avatarId: PlayerAvatarId;
  /** 6 pitch classes (0..11) representing the octave-invariant 6-note Secret Melody */
  secretMelodyPitchClasses: [number, number, number, number, number, number];
  fallbackPin?: string;
  preferences: SensoryPreferences;
  createdAt: number;
}

export interface StoredCustomSong {
  id: string;
  profileId: string;
  title: string;
  subtitle: string;
  format: 'musicxml' | 'mxl' | 'midi';
  xmlText: string;
  addedAt: number;
}

export interface RecordedNoteFrame {
  midiNote: number;
  velocity: number;
  songTimeMs: number;
  durationMs: number;
  hand?: HandTrack;
}

export interface ConcertReplayRecord {
  id: string;
  profileId: string;
  songId: string;
  songTitle: string;
  level: DifficultyLevel;
  score: number;
  rank: PerformanceRank;
  accuracyPercent: number;
  maxStreak: number;
  recordedAt: number;
  frames: RecordedNoteFrame[];
}

/**
 * Revas KB-330 physical range: 61 keys (5 octaves, C2 = 36 to C7 = 96).
 * Standard 88-key range: A0 = 21 to C8 = 108.
 */
export const KEYBOARD_RANGES: Record<KeyboardLayoutMode, { minMidi: number; maxMidi: number }> = {
  '61-key': { minMidi: 36, maxMidi: 96 },
  '88-key': { minMidi: 21, maxMidi: 108 },
};

export interface NoteEvent {
  midiNote: number;
  pitchClass: number; // 0..11 (0 = C, 9 = A)
  velocity: number; // 0.0..1.0
  timestampMs: number; // aligned to performance.now()
  confidence: number; // 0.0..1.0
  source: InputSourceType;
}

export interface NoteInputAdapter {
  readonly id: string;
  readonly latencyOffsetMs: number;
  readonly capabilities: {
    polyphonic: boolean;
    velocitySensitive: boolean;
  };
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  onNoteOn(callback: (event: NoteEvent) => void): () => void;
  onNoteOff(callback: (event: NoteEvent) => void): () => void;
}

export interface ScoreNote {
  id: string;
  midiNote: number; // After Smart Range Guard folding when 61-key mode is active
  originalMidiNote: number; // Original pitch in MusicXML before any octave folding
  octaveFolded: boolean;
  pitchClass: number; // 0..11
  hand: HandTrack;
  measureNumber: number; // 1-based measure index
  startTimeMs: number; // Base tempo (1.0x) start time in ms
  durationMs: number; // Base tempo (1.0x) duration in ms
  velocity: number; // 0..1
  isStarPhrase: boolean; // Guitar Hero style Star Power phrase note
  dynamic?: DynamicMarking;
  finger?: number;
}

export interface SongMeasure {
  number: number; // 1-based
  startTimeMs: number;
  endTimeMs: number;
}

export interface SongDocument {
  id: string;
  title: string;
  subtitle: string;
  bpm: number;
  timeSignature: { beats: number; beatType: number };
  durationMs: number;
  measures: SongMeasure[];
  /** Active playable notes filtered for the selected DifficultyLevel */
  playableNotes: ScoreNote[];
  /** Auto-accompaniment notes played by the app synth (e.g. left hand in Level 1 & 2) */
  backingNotes: ScoreNote[];
  /** Raw MusicXML string for OpenSheetMusicDisplay rendering */
  rawMusicXml: string;
}

export interface SeedSongMeta {
  id: string;
  title: string;
  subtitle: string;
  franchise: string;
  category?: 'ocarina-melody' | 'warp-song' | 'hyrule-theme';
  bpm: number;
  timeSignatureLabel: string;
  xmlUrl: string;
  accentColor: string; // Hex color for card/stage aura
  baseDifficultyLabel: string;
}

export interface HitFeedbackEvent {
  id: string;
  noteId: string;
  midiNote: number;
  hand: HandTrack;
  judgment: HitJudgment;
  deltaMs: number;
  pointsAwarded: number;
  streakAfter: number;
  multiplierAfter: 1 | 2 | 3 | 4 | 6 | 8;
  isOverdriveHit: boolean;
  expressiveBonus?: boolean;
  timestampMs: number;
}

export interface MeasurePerformance {
  measureNumber: number;
  totalNotes: number;
  hitNotes: number; // PERFECT + GOOD + OK
  perfectNotes: number;
  accuracyRatio: number; // 0..1
}

export interface GameScoreState {
  score: number;
  streak: number;
  maxStreak: number;
  /** Base multiplier 1..4 from streak; doubles to 2..8 when Overdrive is active */
  baseMultiplier: 1 | 2 | 3 | 4;
  effectiveMultiplier: 1 | 2 | 3 | 4 | 6 | 8;
  /** 0..100 Star Power / Overdrive energy bar */
  overdriveCharge: number;
  isOverdriveActive: boolean;
  overdriveRemainingMs: number;
  counts: Record<HitJudgment, number>;
  totalNotesEvaluated: number;
  totalPlayableNotes: number;
  accuracyPercent: number;
  rockMeter: number; // 0..100 visual crowd/energy meter (never fails/stops song!)
  milestoneBanner: string | null; // e.g. "25 STREAK — ON FIRE!", "OVERDRIVE 8x!", "FULL COMBO!"
  measureStats: Record<number, MeasurePerformance>;
  expressiveHits?: number;
  rank: PerformanceRank;
}
