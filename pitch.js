// db: dB per bin, as AnalyserNode.getFloatFrequencyData returns it.
// Returns the strongest peak in [minHz, maxHz] in Hz, or null if no clear peak.
export function detectPeak(db, sampleRate, fftSize, minHz, maxHz, minProminenceDb = 10) {
  const binHz = sampleRate / fftSize;
  const lo = Math.max(1, Math.floor(minHz / binHz));
  const hi = Math.min(db.length - 2, Math.ceil(maxHz / binHz));
  let best = lo;
  for (let i = lo; i <= hi; i++) if (db[i] > db[best]) best = i;
  // Peak on the range edge: the real peak is probably outside it.
  if (best === lo || best === hi) return null;
  const sorted = Array.from(db.subarray(lo, hi + 1)).sort((a, b) => a - b);
  if (db[best] - sorted[sorted.length >> 1] < minProminenceDb) return null;
  // Parabolic interpolation between neighbouring bins for sub-bin accuracy.
  const a = db[best - 1], b = db[best], c = db[best + 1];
  const offset = (0.5 * (a - c)) / (a - 2 * b + c);
  return Number.isFinite(offset) ? (best + offset) * binHz : best * binHz;
}

// Continuous pitch of a sustained note (strings), McLeod-style normalized autocorrelation.
// x: time-domain samples. Returns Hz or null when the signal isn't clearly pitched.
// Takes the first period peak within 90% of the best, which avoids octave errors from strong overtones.
export function detectPitch(x, sampleRate, minHz, maxHz, minClarity = 0.8) {
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxLag = Math.min(Math.ceil(sampleRate / minHz), Math.floor(x.length / 2) - 1);
  const w = x.length - maxLag - 1;
  const nsdf = new Float32Array(maxLag + 2);
  nsdf[0] = 1;
  for (let tau = 1; tau <= maxLag + 1; tau++) {
    let acf = 0, m = 0;
    for (let i = 0; i < w; i++) {
      const a = x[i], b = x[i + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }
  const peaks = [];
  let crossed = false; // skip the lag-0 lobe
  for (let t = 1; t <= maxLag; t++) {
    if (nsdf[t] < 0) crossed = true;
    if (crossed && t >= minLag && nsdf[t] > 0 && nsdf[t] >= nsdf[t - 1] && nsdf[t] > nsdf[t + 1]) peaks.push(t);
  }
  if (!peaks.length) return null;
  const top = Math.max(...peaks.map((t) => nsdf[t]));
  if (top < minClarity) return null;
  const t = peaks.find((p) => nsdf[p] >= 0.9 * top);
  const a = nsdf[t - 1], b = nsdf[t], c = nsdf[t + 1];
  const den = a - 2 * b + c;
  return sampleRate / (t + (den ? (0.5 * (a - c)) / den : 0));
}

export function rms(samples, from = 0) {
  let sum = 0;
  for (let i = from; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / (samples.length - from));
}
