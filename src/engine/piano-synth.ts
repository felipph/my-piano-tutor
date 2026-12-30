import { midiToFrequency } from './note-utils';

interface ActiveVoice {
  oscillators: OscillatorNode[];
  gain: GainNode;
  filter: BiquadFilterNode;
}

const MASTER_GAIN = 0.18;
const ATTACK_SEC = 0.012;
const RELEASE_SEC = 0.18;

export class PianoSynth {
  private audioContext: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private readonly voices = new Map<number, ActiveVoice>();

  async resume(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  }

  noteOn(midiNote: number, velocity = 0.8): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    this.noteOff(midiNote);

    const now = ctx.currentTime;
    const freq = midiToFrequency(midiNote);
    const amp = Math.min(1, Math.max(0.05, velocity)) * 0.9;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4200, freq * 6.5), now);
    filter.Q.setValueAtTime(0.7, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(amp, now + ATTACK_SEC);
    gain.gain.exponentialRampToValueAtTime(amp * 0.55, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(amp * 0.28, now + 0.7);

    const fundamental = ctx.createOscillator();
    fundamental.type = 'triangle';
    fundamental.frequency.setValueAtTime(freq, now);

    const second = ctx.createOscillator();
    second.type = 'sine';
    second.frequency.setValueAtTime(freq * 2, now);
    const secondGain = ctx.createGain();
    secondGain.gain.setValueAtTime(0.28, now);

    const third = ctx.createOscillator();
    third.type = 'sine';
    third.frequency.setValueAtTime(freq * 3, now);
    const thirdGain = ctx.createGain();
    thirdGain.gain.setValueAtTime(0.12, now);

    fundamental.connect(filter);
    second.connect(secondGain);
    secondGain.connect(filter);
    third.connect(thirdGain);
    thirdGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain!);

    fundamental.start(now);
    second.start(now);
    third.start(now);

    this.voices.set(midiNote, {
      oscillators: [fundamental, second, third],
      gain,
      filter,
    });
  }

  noteOff(midiNote: number): void {
    const voice = this.voices.get(midiNote);
    const ctx = this.audioContext;
    if (!voice || !ctx) {
      return;
    }

    const now = ctx.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setValueAtTime(Math.max(voice.gain.gain.value, 0.0001), now);
    voice.gain.gain.exponentialRampToValueAtTime(0.0001, now + RELEASE_SEC);

    const stopAt = now + RELEASE_SEC + 0.02;
    for (const osc of voice.oscillators) {
      try {
        osc.stop(stopAt);
      } catch {
        // Oscillator may already be stopped.
      }
    }

    this.voices.delete(midiNote);
    window.setTimeout(() => {
      voice.gain.disconnect();
      voice.filter.disconnect();
    }, (RELEASE_SEC + 0.05) * 1000);
  }

  playNote(midiNote: number, durationMs = 400, velocity = 0.8): void {
    this.noteOn(midiNote, velocity);
    const delay = Math.max(40, durationMs);
    window.setTimeout(() => {
      this.noteOff(midiNote);
    }, delay);
  }

  playMetronomeTick(accent = false): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.22 : 0.12, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playStudioClick(accent = false): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = accent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(accent ? 3400 : 2600, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.16 : 0.1, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.024);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.audioContext) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, this.audioContext.currentTime, 0.02);
    }
    if (muted) {
      for (const midi of [...this.voices.keys()]) {
        this.noteOff(midi);
      }
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  getHardwareTimeMs(): number | null {
    if (this.audioContext && this.audioContext.state === 'running') {
      return this.audioContext.currentTime * 1000;
    }
    return null;
  }

  dispose(): void {
    for (const midi of [...this.voices.keys()]) {
      this.noteOff(midi);
    }
    this.masterGain?.disconnect();
    this.masterGain = null;
    if (this.audioContext) {
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }
  }

  private ensureContext(): AudioContext {
    if (this.audioContext && this.masterGain) {
      return this.audioContext;
    }

    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) {
      throw new Error('Web Audio API is not available.');
    }

    this.audioContext = new AudioContextCtor();
    this.masterGain = this.audioContext.createGain();
    this.masterGain.gain.value = this.muted ? 0 : MASTER_GAIN;
    this.masterGain.connect(this.audioContext.destination);
    return this.audioContext;
  }
}
