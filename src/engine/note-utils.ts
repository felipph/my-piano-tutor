import {
  KEYBOARD_RANGES,
  type HandTrack,
  type KeyboardLayoutMode,
  type NoteNotationMode,
} from '@/types/music';

const CDE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const DOREMI_NAMES = [
  'Dó',
  'Dó#',
  'Ré',
  'Ré#',
  'Mi',
  'Fá',
  'Fá#',
  'Sol',
  'Sol#',
  'Lá',
  'Lá#',
  'Si',
] as const;

const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

function normalizePitchClass(value: number): number {
  return ((Math.round(value) % 12) + 12) % 12;
}

export function pitchClassToName(pitchClass: number, mode: NoteNotationMode): string {
  const pc = normalizePitchClass(pitchClass);
  return mode === 'doremi' ? DOREMI_NAMES[pc] : CDE_NAMES[pc];
}

export function midiToNoteName(
  midiNote: number,
  mode: NoteNotationMode,
  includeOctave = true,
): string {
  const rounded = Math.round(midiNote);
  const name = pitchClassToName(rounded, mode);
  if (!includeOctave) {
    return name;
  }
  const octave = Math.floor(rounded / 12) - 1;
  return `${name}${octave}`;
}

export function isBlackKey(midiNote: number): boolean {
  return BLACK_PITCH_CLASSES.has(normalizePitchClass(midiNote));
}

export function midiToFrequency(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

export function frequencyToMidi(freqHz: number): { midiNote: number; centsOff: number } {
  if (!Number.isFinite(freqHz) || freqHz <= 0) {
    return { midiNote: 0, centsOff: 0 };
  }
  const midiFloat = 69 + 12 * Math.log2(freqHz / 440);
  const midiNote = Math.round(midiFloat);
  const centsOff = (midiFloat - midiNote) * 100;
  return { midiNote, centsOff };
}

export function foldMidiToKeyboardRange(
  midiNote: number,
  layout: KeyboardLayoutMode,
): { midiNote: number; folded: boolean } {
  const range = KEYBOARD_RANGES[layout];
  let foldedMidi = Math.round(midiNote);
  const original = foldedMidi;

  while (foldedMidi < range.minMidi) {
    foldedMidi += 12;
  }
  while (foldedMidi > range.maxMidi) {
    foldedMidi -= 12;
  }

  return { midiNote: foldedMidi, folded: foldedMidi !== original };
}

export function isLedgerLineMidi(midiNote: number, hand: HandTrack): boolean {
  const midi = Math.round(midiNote);
  if (hand === 'right') {
    return midi < 62 || midi > 79;
  }
  return midi < 41 || midi > 59;
}
