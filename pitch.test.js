import assert from 'node:assert/strict';
import { detectPeak } from './pitch.js';

const SR = 48000, N = 16384;
let seed = 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

// dB spectrum like AnalyserNode (Blackman window), only for bins near the search range.
function spectrum(signal, minHz, maxHz) {
  const db = new Float32Array(N / 2).fill(-Infinity);
  const binHz = SR / N;
  const w = signal.map((x, n) => x * (0.42 - 0.5 * Math.cos((2 * Math.PI * n) / N) + 0.08 * Math.cos((4 * Math.PI * n) / N)));
  for (let k = Math.floor(minHz / binHz) - 1; k <= Math.ceil(maxHz / binHz) + 1; k++) {
    let re = 0, im = 0;
    for (let n = 0; n < N; n++) { re += w[n] * Math.cos((2 * Math.PI * k * n) / N); im -= w[n] * Math.sin((2 * Math.PI * k * n) / N); }
    db[k] = 20 * Math.log10(Math.hypot(re, im) / N);
  }
  return db;
}
const tone = (modes, noise = 0) => Array.from({ length: N }, (_, n) => {
  const t = n / SR;
  return modes.reduce((s, [f, a, decay = 0]) => s + a * Math.exp(-decay * t) * Math.sin(2 * Math.PI * f * t), 0) + noise * rand();
});
const check = (name, sig, min, max, expect) => {
  const hz = detectPeak(spectrum(sig, min, max), SR, N, min, max);
  if (expect === null) assert.equal(hz, null, name);
  else assert.ok(hz !== null && Math.abs(hz - expect) < 1, `${name}: got ${hz}, want ${expect}`);
  console.log('ok', name, hz?.toFixed(2) ?? null);
};

check('sine 200', tone([[200, 1]]), 150, 260, 200);
check('sine 237.3 (between bins)', tone([[237.3, 1]]), 150, 300, 237.3);
check('decaying drum modes, lug range', tone([[150, 1, 6], [238.5, 0.8, 8], [321, 0.5, 12]], 0.02), 180, 290, 238.5);
check('kick 86 Hz', tone([[86, 1, 4], [137, 0.6, 6]], 0.02), 56, 127, 86);
check('noise only', tone([], 0.1), 150, 300, null);
