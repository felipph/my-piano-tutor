import type { NoteEvent } from '@/types/music';

export interface MelodyPreset {
  id: string;
  label: string;
  origin: string;
  pitchClasses: [number, number, number, number, number, number];
}

export const MELODY_PRESETS: MelodyPreset[] = [
  {
    id: 'sarias-song',
    label: "Saria's Song (Lost Woods)",
    origin: 'Zelda: Ocarina of Time',
    pitchClasses: [5, 9, 11, 5, 9, 11],
  },
  {
    id: 'zeldas-lullaby',
    label: "Zelda's Lullaby",
    origin: 'Zelda: Ocarina of Time',
    pitchClasses: [11, 2, 9, 7, 9, 11],
  },
  {
    id: 'song-of-storms',
    label: 'Song of Storms',
    origin: 'Zelda: Ocarina of Time',
    pitchClasses: [2, 5, 2, 2, 5, 2],
  },
  {
    id: 'hero-triad',
    label: 'Fanfarra Heroica',
    origin: 'Acorde Dó Maior',
    pitchClasses: [0, 4, 7, 0, 7, 4],
  },
  {
    id: 'eponas-song',
    label: "Epona's Song",
    origin: 'Zelda: Ocarina of Time',
    pitchClasses: [2, 11, 9, 2, 11, 9],
  },
  {
    id: 'song-of-time',
    label: 'Song of Time',
    origin: 'Zelda: Ocarina of Time',
    pitchClasses: [2, 9, 5, 2, 9, 5],
  },
  {
    id: 'suns-song',
    label: "Sun's Song",
    origin: 'Zelda: Ocarina of Time',
    pitchClasses: [9, 5, 2, 9, 5, 2],
  },
  {
    id: 'minuet-of-forest',
    label: 'Minuet of Forest',
    origin: 'Zelda: Ocarina of Time',
    pitchClasses: [2, 2, 11, 9, 11, 9],
  },
  {
    id: 'prelude-of-light',
    label: 'Prelude of Light',
    origin: 'Zelda: Ocarina of Time',
    pitchClasses: [2, 9, 2, 9, 11, 9],
  },
];

export type MelodyStepResult = {
  status: 'ignored' | 'reset' | 'progress' | 'unlocked' | 'mismatch';
  enteredPitchClasses: number[];
};

const DEFAULT_DEBOUNCE_SAME_NOTE_MS = 180;
const DEFAULT_IDLE_RESET_MS = 4000;
const DEFAULT_RESET_MIDI_NOTE = 36;
const MELODY_LENGTH = 6;

export class SecretMelodyMatcher {
  private readonly debounceSameNoteMs: number;
  private readonly idleResetMs: number;
  private readonly resetMidiNote: number;
  private buffer: number[] = [];
  private lastNoteTimeMs: number | null = null;
  private lastPitchClass: number | null = null;

  constructor(options?: { debounceSameNoteMs?: number; idleResetMs?: number; resetMidiNote?: number }) {
    this.debounceSameNoteMs = options?.debounceSameNoteMs ?? DEFAULT_DEBOUNCE_SAME_NOTE_MS;
    this.idleResetMs = options?.idleResetMs ?? DEFAULT_IDLE_RESET_MS;
    this.resetMidiNote = options?.resetMidiNote ?? DEFAULT_RESET_MIDI_NOTE;
  }

  clear(): void {
    this.buffer = [];
    this.lastNoteTimeMs = null;
    this.lastPitchClass = null;
  }

  getEnteredPitchClasses(): number[] {
    return [...this.buffer];
  }

  pushNote(
    event: Pick<NoteEvent, 'midiNote' | 'pitchClass' | 'timestampMs'>,
    targetMelody?: [number, number, number, number, number, number],
  ): MelodyStepResult {
    if (
      this.buffer.length > 0 &&
      this.lastNoteTimeMs !== null &&
      event.timestampMs - this.lastNoteTimeMs > this.idleResetMs
    ) {
      this.buffer = [];
      this.lastPitchClass = null;
    }

    const resetPitchClass = this.resetMidiNote % 12;
    const nextExpected = targetMelody?.[this.buffer.length];
    if (
      event.midiNote === this.resetMidiNote &&
      this.buffer.length >= 1 &&
      (!targetMelody || nextExpected !== resetPitchClass)
    ) {
      this.clear();
      this.lastNoteTimeMs = event.timestampMs;
      return { status: 'reset', enteredPitchClasses: [] };
    }

    if (
      this.lastPitchClass !== null &&
      event.pitchClass === this.lastPitchClass &&
      this.lastNoteTimeMs !== null &&
      event.timestampMs - this.lastNoteTimeMs < this.debounceSameNoteMs
    ) {
      return { status: 'ignored', enteredPitchClasses: [...this.buffer] };
    }

    this.buffer.push(event.pitchClass);
    this.lastPitchClass = event.pitchClass;
    this.lastNoteTimeMs = event.timestampMs;

    if (this.buffer.length < MELODY_LENGTH) {
      return { status: 'progress', enteredPitchClasses: [...this.buffer] };
    }

    const enteredPitchClasses = [...this.buffer];
    const matched =
      !targetMelody || targetMelody.every((pitchClass, index) => pitchClass === enteredPitchClasses[index]);

    this.clear();

    if (matched) {
      return { status: 'unlocked', enteredPitchClasses };
    }
    return { status: 'mismatch', enteredPitchClasses };
  }
}
