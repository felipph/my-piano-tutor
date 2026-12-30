/* Pitch detection AudioWorklet — McLeod Pitch Method (NSDF). Main thread stays free. */

const WINDOW_SIZE = 2048;
const HOP_SIZE = 1024;
const MIN_FREQ_HZ = 65;
const MAX_FREQ_HZ = 2100;
const RMS_THRESHOLD = 0.01;
const CLARITY_THRESHOLD = 0.8;
const PEAK_CUTOFF = 0.9;

function computeRms(buffer) {
  let sum = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const sample = buffer[i];
    sum += sample * sample;
  }
  return Math.sqrt(sum / buffer.length);
}

function detectPitchMpm(buffer, sampleRate) {
  const rms = computeRms(buffer);
  if (rms < RMS_THRESHOLD) {
    return { frequencyHz: 0, clarity: 0, rms };
  }

  const n = buffer.length;
  const minLag = Math.max(2, Math.floor(sampleRate / MAX_FREQ_HZ));
  const maxLag = Math.min(n - 2, Math.ceil(sampleRate / MIN_FREQ_HZ));
  if (maxLag <= minLag) {
    return { frequencyHz: 0, clarity: 0, rms };
  }

  const nsdf = new Float32Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag += 1) {
    let acf = 0;
    let divisor = 0;
    const limit = n - lag;
    for (let i = 0; i < limit; i += 1) {
      const a = buffer[i];
      const b = buffer[i + lag];
      acf += a * b;
      divisor += a * a + b * b;
    }
    nsdf[lag] = divisor > 0 ? (2 * acf) / divisor : 0;
  }

  const peaks = [];
  for (let lag = minLag; lag < maxLag; lag += 1) {
    const prev = nsdf[lag - 1];
    const curr = nsdf[lag];
    const next = nsdf[lag + 1];
    if (curr > 0 && curr >= prev && curr > next) {
      peaks.push(lag);
    }
  }

  if (peaks.length === 0) {
    return { frequencyHz: 0, clarity: 0, rms };
  }

  let highest = 0;
  for (let i = 0; i < peaks.length; i += 1) {
    highest = Math.max(highest, nsdf[peaks[i]]);
  }

  const cutoff = highest * PEAK_CUTOFF;
  let chosen = peaks[0];
  for (let i = 0; i < peaks.length; i += 1) {
    if (nsdf[peaks[i]] >= cutoff) {
      chosen = peaks[i];
      break;
    }
  }

  const clarity = nsdf[chosen];
  if (clarity < CLARITY_THRESHOLD) {
    return { frequencyHz: 0, clarity, rms };
  }

  let tau = chosen;
  if (chosen > 0 && chosen < maxLag) {
    const a = nsdf[chosen - 1];
    const b = nsdf[chosen];
    const c = nsdf[chosen + 1];
    const denom = a - 2 * b + c;
    if (denom !== 0) {
      tau = chosen + (0.5 * (a - c)) / denom;
    }
  }

  const frequencyHz = tau > 0 ? sampleRate / tau : 0;
  if (frequencyHz < MIN_FREQ_HZ || frequencyHz > MAX_FREQ_HZ) {
    return { frequencyHz: 0, clarity, rms };
  }

  return { frequencyHz, clarity, rms };
}

class PitchProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring = new Float32Array(WINDOW_SIZE);
    this.writeIndex = 0;
    this.filled = 0;
    this.samplesSinceHop = 0;
    this.linear = new Float32Array(WINDOW_SIZE);
  }

  linearize() {
    const start = this.writeIndex;
    for (let i = 0; i < WINDOW_SIZE; i += 1) {
      this.linear[i] = this.ring[(start + i) % WINDOW_SIZE];
    }
    return this.linear;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) {
      return true;
    }

    for (let i = 0; i < channel.length; i += 1) {
      this.ring[this.writeIndex] = channel[i];
      this.writeIndex = (this.writeIndex + 1) % WINDOW_SIZE;
      if (this.filled < WINDOW_SIZE) {
        this.filled += 1;
      }
      this.samplesSinceHop += 1;

      if (this.filled >= WINDOW_SIZE && this.samplesSinceHop >= HOP_SIZE) {
        this.samplesSinceHop = 0;
        const window = this.linearize();
        const result = detectPitchMpm(window, sampleRate);
        this.port.postMessage({
          type: 'pitch',
          frequencyHz: result.frequencyHz,
          clarity: result.clarity,
          rms: result.rms,
        });
      }
    }

    return true;
  }
}

registerProcessor('pitch-processor', PitchProcessor);
