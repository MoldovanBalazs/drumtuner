import assert from 'node:assert/strict';
import { detectPitch, rms } from './pitch.js';
import { noteHz, cents, nearestNote, nearestString, listenRange, levelGate, INSTRUMENTS } from './strings.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b}`);

near(noteHz('A4'), 440, 1e-9, 'A4');
near(noteHz('E2'), 82.41, 0.01, 'E2');
near(noteHz('B0'), 30.87, 0.01, 'B0');
near(cents(445, 440), 19.56, 0.01, 'cents');
assert.equal(nearestNote(261.63), 'C4');
assert.equal(nearestNote(466.16), 'A#4');
assert.equal(nearestString(100, INSTRUMENTS[0].notes), 'A2');
assert.equal(nearestString(160, INSTRUMENTS[0].notes), 'D3');

// Plucked-string-like signal: weak fundamental, strong 2nd harmonic, plus noise.
const SR = 48000;
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const pluck = (f0, n, harmonics) => Float32Array.from({ length: n }, (_, i) =>
  harmonics.reduce((s, a, k) => s + a * Math.sin(2 * Math.PI * f0 * (k + 1) * (i / SR)), 0) + 0.02 * rand());

for (const inst of INSTRUMENTS.slice(0, 6)) {
  const [min, max] = listenRange(inst.notes);
  for (const note of inst.notes) {
    const f0 = noteHz(note) * 1.01; // 17 cents sharp
    const n = Math.min(16384, Math.ceil(SR / min) * 2 + 1024); // same window as the app
    const hz = detectPitch(pluck(f0, n, [0.5, 1, 0.6, 0.4, 0.3]), SR, min, max);
    assert.ok(hz !== null, `${inst.name} ${note}: no pitch`);
    near(cents(hz, f0), 0, 3, `${inst.name} ${note} (cents off)`);
  }
}
// Chromatic range covers a mid note; silence/noise gives nothing.
const [cmin, cmax] = listenRange([]);
near(detectPitch(pluck(523.25, 8192, [1, 0.5]), SR, cmin, cmax), 523.25, 1, 'C5 chromatic');
assert.equal(detectPitch(Float32Array.from({ length: 4096 }, rand), SR, 70, 500), null, 'noise');
// Full gate + detector pipeline, frame by frame like the app (every 66 ms, last n samples).
function run(signal, notes) {
  const gate = levelGate();
  const [min, max] = listenRange(notes);
  const n = Math.min(16384, Math.ceil(SR / min) * 2 + 1024);
  const out = [];
  for (let end = n; end <= signal.length; end += Math.round(SR * 0.066)) {
    const win = signal.subarray(end - n, end);
    const level = rms(win);
    const hz = gate.open(level) ? detectPitch(win, SR, min, max) : null;
    gate.learn(level, hz !== null);
    out.push(hz);
  }
  return out;
}
const concat = (...parts) => { const o = new Float32Array(parts.reduce((s, p) => s + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
const room = (sec) => Float32Array.from({ length: SR * sec }, (_, i) =>
  0.0025 * Math.sin(2 * Math.PI * 50 * i / SR) + 0.001 * Math.sin(2 * Math.PI * 100 * i / SR) + 0.0015 * rand());
// Karplus-Strong pluck: a realistic decaying string.
function ksPluck(f0, sec, gain) {
  seed = 11; // same pluck every run: a random start can make a note arbitrarily quiet
  const N = Math.round(SR / f0), buf = Float32Array.from({ length: N }, rand), out = new Float32Array(SR * sec);
  for (let i = 0; i < out.length; i++) { const j = i % N; out[i] = buf[j] * gain; buf[j] = 0.997 * 0.5 * (buf[j] + buf[(j + 1) % N]); }
  return out;
}
const addRoom = (sig) => { const r = room(Math.ceil(sig.length / SR)); return sig.map((x, i) => x + r[i]); };
const quietRoom = (sec) => Float32Array.from({ length: SR * sec }, () => 0.0005 * rand()); // good mic, quiet room

// Regression: in a quiet room a soft pluck stayed under the old fixed 0.005 gate, so the needle never moved.
const GAIN = 0.02;
for (const note of ['E2', 'A2', 'D3', 'G3']) {
  const q = quietRoom(3), sig = concat(q.subarray(0, SR), ksPluck(noteHz(note), 2, GAIN).map((x, i) => x + q[SR + i]));
  const reads = run(sig, INSTRUMENTS[0].notes).filter((h) => h !== null);
  assert.ok(reads.length >= 5, `quiet ${note}: only ${reads.length} readings`);
  const med = reads.sort((a, b) => a - b)[reads.length >> 1];
  near(cents(med, SR / (Math.round(SR / noteHz(note)) + 0.5)), 0, 10, `quiet ${note} median`);
}
// Mains hum + room noise alone: no notes, in every mode (bass/chromatic reach down to 50 Hz).
for (const inst of INSTRUMENTS) {
  assert.equal(run(room(4), inst.notes).filter((h) => h !== null).length, 0, `hum read as a note on ${inst.name}`);
}
// A bowed/sustained note (violin A4, 10 s, constant level) keeps reading to the end.
const bowed = addRoom(pluck(440, SR * 10, [1, 0.6, 0.4]).map((x) => x * 0.02));
const tail = run(concat(room(1), bowed), INSTRUMENTS[5].notes).slice(-15);
assert.ok(tail.every((h) => h !== null && Math.abs(cents(h, 440)) < 3), 'sustained note cut off or drifted');
console.log('ok strings');
