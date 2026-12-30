import type { NoteEvent, NoteInputAdapter } from '@/types/music';

const KEY_TO_SEMITONE: Record<string, number> = {
  a: 0,
  w: 1,
  s: 2,
  e: 3,
  d: 4,
  f: 5,
  t: 6,
  g: 7,
  y: 8,
  h: 9,
  u: 10,
  j: 11,
  k: 12,
  o: 13,
  l: 14,
  p: 15,
  ';': 16,
  "'": 17,
};

const BASE_MIDI = 60;
const MIN_MIDI = 36;
const MAX_MIDI = 84;

type NoteListener = (event: NoteEvent) => void;

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function pitchClassOf(midiNote: number): number {
  return ((Math.round(midiNote) % 12) + 12) % 12;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

export class VirtualKeyboardAdapter implements NoteInputAdapter {
  readonly id = 'virtual';
  readonly latencyOffsetMs = 0;
  readonly capabilities = { polyphonic: true, velocitySensitive: false };

  private connected = false;
  private octaveShift = 0;
  private readonly pressedKeys = new Set<string>();
  private readonly heldNotes = new Set<number>();
  private readonly noteOnListeners = new Set<NoteListener>();
  private readonly noteOffListeners = new Set<NoteListener>();

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.connected || isTypingTarget(event.target) || event.repeat) {
      return;
    }

    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === 'z') {
      event.preventDefault();
      this.shiftOctave(-1);
      return;
    }
    if (key === 'x') {
      event.preventDefault();
      this.shiftOctave(1);
      return;
    }

    const semitone = KEY_TO_SEMITONE[key];
    if (semitone === undefined) {
      return;
    }

    event.preventDefault();
    if (this.pressedKeys.has(key)) {
      return;
    }
    this.pressedKeys.add(key);
    this.triggerNoteOn(this.mappedMidi(semitone));
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (!this.connected || isTypingTarget(event.target)) {
      return;
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const semitone = KEY_TO_SEMITONE[key];
    if (semitone === undefined) {
      return;
    }
    this.pressedKeys.delete(key);
    this.triggerNoteOff(this.mappedMidi(semitone));
  };

  async connect(): Promise<void> {
    if (this.connected) {
      return;
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleKeyDown);
      window.addEventListener('keyup', this.handleKeyUp);
    }
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDown);
      window.removeEventListener('keyup', this.handleKeyUp);
    }
    for (const midi of [...this.heldNotes]) {
      this.triggerNoteOff(midi);
    }
    this.pressedKeys.clear();
    this.connected = false;
  }

  onNoteOn(callback: (event: NoteEvent) => void): () => void {
    this.noteOnListeners.add(callback);
    return () => {
      this.noteOnListeners.delete(callback);
    };
  }

  onNoteOff(callback: (event: NoteEvent) => void): () => void {
    this.noteOffListeners.add(callback);
    return () => {
      this.noteOffListeners.delete(callback);
    };
  }

  triggerNoteOn(midiNote: number, velocity = 0.85): void {
    if (this.heldNotes.has(midiNote)) {
      return;
    }
    this.heldNotes.add(midiNote);
    const event: NoteEvent = {
      midiNote,
      pitchClass: pitchClassOf(midiNote),
      velocity: Math.min(1, Math.max(0, velocity)),
      timestampMs: nowMs(),
      confidence: 1,
      source: 'virtual',
    };
    for (const listener of this.noteOnListeners) {
      listener(event);
    }
  }

  triggerNoteOff(midiNote: number): void {
    if (!this.heldNotes.has(midiNote)) {
      return;
    }
    this.heldNotes.delete(midiNote);
    const event: NoteEvent = {
      midiNote,
      pitchClass: pitchClassOf(midiNote),
      velocity: 0,
      timestampMs: nowMs(),
      confidence: 1,
      source: 'virtual',
    };
    for (const listener of this.noteOffListeners) {
      listener(event);
    }
  }

  private mappedMidi(semitone: number): number {
    return Math.min(MAX_MIDI, Math.max(MIN_MIDI, BASE_MIDI + this.octaveShift * 12 + semitone));
  }

  private shiftOctave(delta: number): void {
    const next = this.octaveShift + delta;
    const lowest = BASE_MIDI + next * 12;
    const highest = lowest + 17;
    if (lowest < MIN_MIDI || highest > MAX_MIDI) {
      return;
    }
    this.octaveShift = next;
  }
}
