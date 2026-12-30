import type { MidiDeviceInfo, NoteEvent, NoteInputAdapter } from '@/types/music';

type NoteListener = (event: NoteEvent) => void;
type DevicesListener = (devices: MidiDeviceInfo[]) => void;

interface MidiMessageEventLike {
  data: Uint8Array | ArrayLike<number> | null;
}

interface MidiInputLike {
  id: string;
  name?: string | null;
  manufacturer?: string | null;
  onmidimessage: ((event: MidiMessageEventLike) => void) | null;
}

interface MidiAccessLike {
  inputs: {
    forEach(callback: (input: MidiInputLike, key?: string, map?: unknown) => void): void;
  };
  onstatechange: ((event: unknown) => void) | null;
}

export type RequestMidiAccessFn = (options?: { sysex?: boolean }) => Promise<MidiAccessLike>;

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function pitchClassOf(midiNote: number): number {
  return ((Math.round(midiNote) % 12) + 12) % 12;
}

function transportForName(name: string): 'usb-midi' | 'ble-midi' {
  const normalized = name.toLowerCase();
  return normalized.includes('bluetooth') || normalized.includes('ble') ? 'ble-midi' : 'usb-midi';
}

function toDeviceInfo(input: MidiInputLike): MidiDeviceInfo {
  const name = input.name?.trim() || 'MIDI Input';
  return {
    id: input.id,
    name,
    manufacturer: input.manufacturer?.trim() || '',
    transport: transportForName(name),
  };
}

function listInputs(access: MidiAccessLike): MidiInputLike[] {
  const inputs: MidiInputLike[] = [];
  access.inputs.forEach((input) => {
    inputs.push(input);
  });
  return inputs;
}

function defaultRequestMidiAccess(options?: { sysex?: boolean }): Promise<MidiAccessLike> {
  if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') {
    return Promise.reject(new Error('Web MIDI API is not available.'));
  }
  return navigator.requestMIDIAccess(options) as Promise<MidiAccessLike>;
}

export class WebMidiAdapter implements NoteInputAdapter {
  readonly id = 'web-midi';
  readonly latencyOffsetMs = 3;
  readonly capabilities = { polyphonic: true, velocitySensitive: true };

  private readonly requestMidiAccessFn: RequestMidiAccessFn;
  private midiAccess: MidiAccessLike | null = null;
  private connected = false;
  private devices: MidiDeviceInfo[] = [];
  private readonly boundInputs = new Set<MidiInputLike>();
  private readonly noteOnListeners = new Set<NoteListener>();
  private readonly noteOffListeners = new Set<NoteListener>();
  private readonly deviceListeners = new Set<DevicesListener>();

  constructor(requestMidiAccessFn?: RequestMidiAccessFn) {
    this.requestMidiAccessFn = requestMidiAccessFn ?? defaultRequestMidiAccess;
  }

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  async connect(): Promise<void> {
    if (this.connected) {
      return;
    }

    this.midiAccess = await this.requestMidiAccessFn({ sysex: false });
    this.midiAccess.onstatechange = () => {
      this.refreshInputs();
    };
    this.refreshInputs();
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (this.midiAccess) {
      this.midiAccess.onstatechange = null;
    }
    for (const input of this.boundInputs) {
      input.onmidimessage = null;
    }
    this.boundInputs.clear();
    this.midiAccess = null;
    this.devices = [];
    this.connected = false;
    this.emitDevicesChange();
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

  isConnected(): boolean {
    return this.connected;
  }

  getConnectedDevices(): MidiDeviceInfo[] {
    return this.devices.map((device) => ({ ...device }));
  }

  onDevicesChange(cb: (devices: MidiDeviceInfo[]) => void): () => void {
    this.deviceListeners.add(cb);
    return () => {
      this.deviceListeners.delete(cb);
    };
  }

  private refreshInputs(): void {
    if (!this.midiAccess) {
      return;
    }

    const inputs = listInputs(this.midiAccess);
    const live = new Set(inputs);

    for (const input of [...this.boundInputs]) {
      if (!live.has(input)) {
        input.onmidimessage = null;
        this.boundInputs.delete(input);
      }
    }

    for (const input of inputs) {
      if (this.boundInputs.has(input)) {
        continue;
      }
      input.onmidimessage = (event) => {
        this.handleMidiMessage(event, input);
      };
      this.boundInputs.add(input);
    }

    this.devices = inputs.map(toDeviceInfo);
    this.emitDevicesChange();
  }

  private handleMidiMessage(event: MidiMessageEventLike, input: MidiInputLike): void {
    const data = event.data;
    if (!data || data.length < 2) {
      return;
    }

    const status = data[0] ?? 0;
    const command = status & 0xf0;
    const midiNote = data[1] ?? 0;
    const velocityByte = data.length > 2 ? (data[2] ?? 0) : 0;
    const source = transportForName(input.name ?? '');
    const timestampMs = nowMs();

    if (command === 0x90 && velocityByte > 0) {
      const noteEvent: NoteEvent = {
        midiNote,
        pitchClass: pitchClassOf(midiNote),
        velocity: velocityByte / 127,
        timestampMs,
        confidence: 1,
        source,
      };
      for (const listener of this.noteOnListeners) {
        listener(noteEvent);
      }
      return;
    }

    if (command === 0x80 || (command === 0x90 && velocityByte === 0)) {
      const noteEvent: NoteEvent = {
        midiNote,
        pitchClass: pitchClassOf(midiNote),
        velocity: 0,
        timestampMs,
        confidence: 1,
        source,
      };
      for (const listener of this.noteOffListeners) {
        listener(noteEvent);
      }
    }
  }

  private emitDevicesChange(): void {
    const snapshot = this.getConnectedDevices();
    for (const listener of this.deviceListeners) {
      listener(snapshot);
    }
  }
}
