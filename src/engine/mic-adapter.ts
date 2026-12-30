import type { NoteEvent, NoteInputAdapter } from '@/types/music';
import { frequencyToMidi, midiToFrequency } from './note-utils';

const MIN_FREQ_HZ = 65;
const MAX_FREQ_HZ = 2100;
const DEFAULT_RMS_THRESHOLD = 0.01;
const CLARITY_THRESHOLD = 0.8;
const PEAK_CUTOFF = 0.9;
const NOTE_DEBOUNCE_MS = 110;
const DEFAULT_FFT_THRESHOLD_DB = -55;
const FALLBACK_FFT_SIZE = 2048;
const POLY_FFT_SIZE = 4096;

type PitchListener = (event: NoteEvent) => void;

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function computeRms(buffer: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const sample = buffer[i] ?? 0;
    sum += sample * sample;
  }
  return buffer.length > 0 ? Math.sqrt(sum / buffer.length) : 0;
}

export function detectPitchMpm(
  buffer: Float32Array,
  sampleRate: number,
  rmsThreshold = DEFAULT_RMS_THRESHOLD,
): { frequencyHz: number; clarity: number } | null {
  const rms = computeRms(buffer);
  if (rms < rmsThreshold || buffer.length < 32 || sampleRate <= 0) {
    return null;
  }

  const n = buffer.length;
  const minLag = Math.max(2, Math.floor(sampleRate / MAX_FREQ_HZ));
  const maxLag = Math.min(n - 2, Math.ceil(sampleRate / MIN_FREQ_HZ));
  if (maxLag <= minLag) {
    return null;
  }

  const nsdf = new Float32Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag += 1) {
    let acf = 0;
    let divisor = 0;
    const limit = n - lag;
    for (let i = 0; i < limit; i += 1) {
      const a = buffer[i] ?? 0;
      const b = buffer[i + lag] ?? 0;
      acf += a * b;
      divisor += a * a + b * b;
    }
    nsdf[lag] = divisor > 0 ? (2 * acf) / divisor : 0;
  }

  const peaks: number[] = [];
  for (let lag = minLag; lag < maxLag; lag += 1) {
    const prev = nsdf[lag - 1] ?? 0;
    const curr = nsdf[lag] ?? 0;
    const next = nsdf[lag + 1] ?? 0;
    if (curr > 0 && curr >= prev && curr > next) {
      peaks.push(lag);
    }
  }

  if (peaks.length === 0) {
    return null;
  }

  let highest = 0;
  for (const lag of peaks) {
    highest = Math.max(highest, nsdf[lag] ?? 0);
  }

  const cutoff = highest * PEAK_CUTOFF;
  let chosen = peaks[0] ?? minLag;
  for (const lag of peaks) {
    if ((nsdf[lag] ?? 0) >= cutoff) {
      chosen = lag;
      break;
    }
  }

  const clarity = nsdf[chosen] ?? 0;
  if (clarity < CLARITY_THRESHOLD) {
    return null;
  }

  let tau = chosen;
  if (chosen > 0 && chosen < maxLag) {
    const a = nsdf[chosen - 1] ?? 0;
    const b = nsdf[chosen] ?? 0;
    const c = nsdf[chosen + 1] ?? 0;
    const denom = a - 2 * b + c;
    if (denom !== 0) {
      tau = chosen + (0.5 * (a - c)) / denom;
    }
  }

  const frequencyHz = tau > 0 ? sampleRate / tau : 0;
  if (frequencyHz < MIN_FREQ_HZ || frequencyHz > MAX_FREQ_HZ) {
    return null;
  }

  return { frequencyHz, clarity };
}

export function matchExpectedNotesFft(
  freqDomainDb: Float32Array,
  sampleRate: number,
  fftSize: number,
  expectedMidis: number[],
  thresholdDb = DEFAULT_FFT_THRESHOLD_DB,
): number[] {
  if (expectedMidis.length === 0 || freqDomainDb.length === 0 || fftSize <= 0) {
    return [];
  }

  const binHz = sampleRate / fftSize;
  const matched: number[] = [];

  for (const midi of expectedMidis) {
    const targetHz = midiToFrequency(midi);
    const centerBin = Math.round(targetHz / binHz);
    const windowBins = Math.max(1, Math.round((targetHz * 0.03) / binHz));
    const start = Math.max(1, centerBin - windowBins);
    const end = Math.min(freqDomainDb.length - 2, centerBin + windowBins);

    let peakDb = Number.NEGATIVE_INFINITY;
    let peakBin = centerBin;
    for (let bin = start; bin <= end; bin += 1) {
      const value = freqDomainDb[bin] ?? Number.NEGATIVE_INFINITY;
      if (value > peakDb) {
        peakDb = value;
        peakBin = bin;
      }
    }

    const left = freqDomainDb[Math.max(0, peakBin - windowBins - 1)] ?? Number.NEGATIVE_INFINITY;
    const right =
      freqDomainDb[Math.min(freqDomainDb.length - 1, peakBin + windowBins + 1)] ??
      Number.NEGATIVE_INFINITY;
    const isLocalPeak = peakDb >= left - 1 && peakDb >= right - 1;

    if (peakDb >= thresholdDb && isLocalPeak) {
      matched.push(midi);
    }
  }

  return matched;
}

function pitchClassOf(midiNote: number): number {
  return ((Math.round(midiNote) % 12) + 12) % 12;
}

export class MicInputAdapter implements NoteInputAdapter {
  readonly id = 'mic';
  readonly latencyOffsetMs = 45;
  readonly capabilities = { polyphonic: true, velocitySensitive: false };

  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private timeAnalyser: AnalyserNode | null = null;
  private fftAnalyser: AnalyserNode | null = null;
  private fallbackTimer: number | null = null;
  private fallbackRaf: number | null = null;
  private connected = false;
  private inputLevel = 0;
  private expectedMidis: number[] = [];
  private readonly heldNotes = new Set<number>();
  private readonly lastOnsetMs = new Map<number, number>();
  private readonly noteOnListeners = new Set<PitchListener>();
  private readonly noteOffListeners = new Set<PitchListener>();
  private timeDomainBuffer = new Float32Array(FALLBACK_FFT_SIZE);
  private freqDomainBuffer = new Float32Array(POLY_FFT_SIZE / 2);

  async connect(): Promise<void> {
    if (this.connected) {
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not available in this environment.');
    }

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) {
      throw new Error('Web Audio API is not available.');
    }

    this.audioContext = new AudioContextCtor();
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }

    this.sourceNode = this.audioContext.createMediaStreamSource(this.mediaStream);

    this.fftAnalyser = this.audioContext.createAnalyser();
    this.fftAnalyser.fftSize = POLY_FFT_SIZE;
    this.fftAnalyser.smoothingTimeConstant = 0.35;
    this.sourceNode.connect(this.fftAnalyser);
    this.freqDomainBuffer = new Float32Array(this.fftAnalyser.frequencyBinCount);

    this.timeAnalyser = this.audioContext.createAnalyser();
    this.timeAnalyser.fftSize = FALLBACK_FFT_SIZE;
    this.sourceNode.connect(this.timeAnalyser);
    this.timeDomainBuffer = new Float32Array(this.timeAnalyser.fftSize);

    let workletReady = false;
    try {
      await this.audioContext.audioWorklet.addModule('/worklets/pitch-processor.js');
      this.workletNode = new AudioWorkletNode(this.audioContext, 'pitch-processor');
      this.workletNode.port.onmessage = (event: MessageEvent) => {
        const data = event.data as {
          type?: string;
          frequencyHz?: number;
          clarity?: number;
          rms?: number;
        };
        if (data?.type !== 'pitch') {
          return;
        }
        this.inputLevel = Math.min(1, Math.max(0, data.rms ?? 0));
        this.handlePitchFrame(data.frequencyHz ?? 0, data.clarity ?? 0);
      };
      this.sourceNode.connect(this.workletNode);
      workletReady = true;
    } catch {
      workletReady = false;
    }

    if (!workletReady) {
      this.startFallbackLoop();
    }

    this.connected = true;
  }

  async disconnect(): Promise<void> {
    this.stopFallbackLoop();

    this.workletNode?.port.close();
    this.workletNode?.disconnect();
    this.workletNode = null;

    this.timeAnalyser?.disconnect();
    this.fftAnalyser?.disconnect();
    this.sourceNode?.disconnect();
    this.timeAnalyser = null;
    this.fftAnalyser = null;
    this.sourceNode = null;

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.audioContext) {
      await this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }

    for (const midi of [...this.heldNotes]) {
      this.emitNoteOff(midi, 0.4);
    }
    this.heldNotes.clear();
    this.connected = false;
    this.inputLevel = 0;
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

  setExpectedMidiNotes(midis: number[]): void {
    this.expectedMidis = [...midis];
  }

  getInputLevel(): number {
    return this.inputLevel;
  }

  isConnected(): boolean {
    return this.connected;
  }

  private startFallbackLoop(): void {
    const tick = () => {
      if (!this.timeAnalyser || !this.audioContext) {
        return;
      }
      this.timeAnalyser.getFloatTimeDomainData(this.timeDomainBuffer);
      const rms = computeRms(this.timeDomainBuffer);
      this.inputLevel = Math.min(1, Math.max(0, rms));
      const pitch = detectPitchMpm(this.timeDomainBuffer, this.audioContext.sampleRate);
      this.handlePitchFrame(pitch?.frequencyHz ?? 0, pitch?.clarity ?? 0);
      this.fallbackRaf = window.requestAnimationFrame(tick);
    };

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      this.fallbackRaf = window.requestAnimationFrame(tick);
    } else {
      this.fallbackTimer = window.setInterval(tick, 25) as unknown as number;
    }
  }

  private stopFallbackLoop(): void {
    if (this.fallbackRaf !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.fallbackRaf);
      this.fallbackRaf = null;
    }
    if (this.fallbackTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private handlePitchFrame(frequencyHz: number, clarity: number): void {
    const polyphonic = this.expectedMidis.length > 1 && this.fftAnalyser && this.audioContext;
    if (polyphonic && this.fftAnalyser && this.audioContext) {
      this.fftAnalyser.getFloatFrequencyData(this.freqDomainBuffer);
      const matched = matchExpectedNotesFft(
        this.freqDomainBuffer,
        this.audioContext.sampleRate,
        this.fftAnalyser.fftSize,
        this.expectedMidis,
      );
      this.syncHeldNotes(matched, Math.max(0.55, clarity || 0.7));
      return;
    }

    if (frequencyHz > 0 && clarity >= CLARITY_THRESHOLD) {
      const { midiNote } = frequencyToMidi(frequencyHz);
      this.syncHeldNotes([midiNote], clarity);
      return;
    }

    this.syncHeldNotes([], 0);
  }

  private syncHeldNotes(activeMidis: number[], confidence: number): void {
    const active = new Set(activeMidis);
    for (const midi of [...this.heldNotes]) {
      if (!active.has(midi)) {
        this.heldNotes.delete(midi);
        this.emitNoteOff(midi, confidence);
      }
    }
    for (const midi of active) {
      if (!this.heldNotes.has(midi)) {
        this.tryEmitNoteOn(midi, confidence);
      }
    }
  }

  private tryEmitNoteOn(midiNote: number, confidence: number): void {
    const timestampMs = nowMs();
    const last = this.lastOnsetMs.get(midiNote) ?? Number.NEGATIVE_INFINITY;
    if (timestampMs - last < NOTE_DEBOUNCE_MS) {
      return;
    }
    this.lastOnsetMs.set(midiNote, timestampMs);
    this.heldNotes.add(midiNote);
    const event: NoteEvent = {
      midiNote,
      pitchClass: pitchClassOf(midiNote),
      velocity: 0.8,
      timestampMs,
      confidence: Math.min(1, Math.max(0, confidence)),
      source: 'mic',
    };
    for (const listener of this.noteOnListeners) {
      listener(event);
    }
  }

  private emitNoteOff(midiNote: number, confidence: number): void {
    const event: NoteEvent = {
      midiNote,
      pitchClass: pitchClassOf(midiNote),
      velocity: 0,
      timestampMs: nowMs(),
      confidence: Math.min(1, Math.max(0, confidence)),
      source: 'mic',
    };
    for (const listener of this.noteOffListeners) {
      listener(event);
    }
  }
}
