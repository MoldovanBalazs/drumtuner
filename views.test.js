import assert from 'node:assert/strict';
import { lugStatus, gaugeSvg, drumFaceSvg } from './views.js';

assert.equal(lugStatus(null, 248, 2), 'none');
assert.equal(lugStatus(249.9, 248, 2), 'ok');
assert.equal(lugStatus(246, 248, 2), 'ok');
assert.equal(lugStatus(250.5, 248, 2), 'high');
assert.equal(lugStatus(240, 248, 2), 'low');
assert.equal(lugStatus(240, null, 2), 'read'); // free tuning, no target
assert.ok(drumFaceSvg([210.4], 0, null, 2).includes('aria-label="Lug 1, 210.4 Hz"'));

// Needle: none without a reading; pinned at the end stop when far off.
assert.ok(!gaugeSvg(null, 2).includes('needle'));
const needleEnd = (svg) => svg.match(/class="needle"/) && svg.match(/x2="([\d.-]+)" y2="([\d.-]+)" class="needle"/).slice(1).map(Number);
assert.deepEqual(needleEnd(gaugeSvg(0, 2)), [150, 40]);       // straight up
assert.deepEqual(needleEnd(gaugeSvg(500, 2)), [260, 150]);    // clamped right
assert.deepEqual(needleEnd(gaugeSvg(-500, 2)), [40, 150]);    // clamped left

// One clickable lug per reading, selected one marked.
const face = drumFaceSvg([248, null, 260, 240], 1, 248, 2);
assert.equal(face.match(/data-lug=/g).length, 4);
assert.ok(face.includes('class="lug none sel"'));
console.log('ok views');
