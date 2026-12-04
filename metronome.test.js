import assert from 'node:assert/strict';
import { dueBeats } from './metronome.js';

const s = { nextTime: 0, beat: 0 };
// 120 BPM = 0.5 s per beat: up to 1.6 s -> beats at 0, 0.5, 1.0, 1.5
let got = dueBeats(s, 1.6, 120, 4);
assert.deepEqual(got.map((b) => b.time), [0, 0.5, 1, 1.5]);
assert.deepEqual(got.map((b) => b.beat), [0, 1, 2, 3]);
// Next call continues without gaps or repeats, and wraps the bar.
got = dueBeats(s, 2.1, 120, 4);
assert.deepEqual(got, [{ time: 2, beat: 0 }]);
// Nothing new due yet.
assert.deepEqual(dueBeats(s, 2.4, 120, 4), []);
// Tempo change applies from the next beat.
got = dueBeats(s, 3.0, 60, 3);
assert.deepEqual(got, [{ time: 2.5, beat: 1 }]);
assert.equal(s.nextTime, 3.5);
console.log('ok metronome scheduler');
