import type { NoteEvent, NoteInputAdapter } from '@/types/music';

type NoteListener = (event: NoteEvent) => void;

export class NoteEventBus {
  private readonly noteOnListeners = new Set<NoteListener>();
  private readonly noteOffListeners = new Set<NoteListener>();

  registerAdapter(adapter: NoteInputAdapter): () => void {
    const unsubscribeOn = adapter.onNoteOn((event) => this.emitNoteOn(event));
    const unsubscribeOff = adapter.onNoteOff((event) => this.emitNoteOff(event));
    return () => {
      unsubscribeOn();
      unsubscribeOff();
    };
  }

  emitNoteOn(event: NoteEvent): void {
    for (const listener of this.noteOnListeners) {
      listener(event);
    }
  }

  emitNoteOff(event: NoteEvent): void {
    for (const listener of this.noteOffListeners) {
      listener(event);
    }
  }

  onNoteOn(cb: (event: NoteEvent) => void): () => void {
    this.noteOnListeners.add(cb);
    return () => {
      this.noteOnListeners.delete(cb);
    };
  }

  onNoteOff(cb: (event: NoteEvent) => void): () => void {
    this.noteOffListeners.add(cb);
    return () => {
      this.noteOffListeners.delete(cb);
    };
  }
}
