import assert from 'node:assert/strict';
import { addToKit, kitDrums, presetOf } from './kit.js';
import { PRESETS } from './presets.js';

let kit = [];
kit = addToKit(kit, 'Tom-12');
kit = addToKit(kit, 'Kick-22');
kit = addToKit(kit, 'Tom-12');
kit = addToKit(kit, 'Tom-12');
assert.deepEqual(kit, ['Tom-12', 'Kick-22', 'Tom-12#2', 'Tom-12#3']);

// Removing the middle one, then adding again, reuses the free id.
kit = addToKit(kit.filter((id) => id !== 'Tom-12#2'), 'Tom-12');
assert.deepEqual(kit, ['Tom-12', 'Kick-22', 'Tom-12#3', 'Tom-12#2']);

const drums = kitDrums(kit);
assert.deepEqual(drums.map((d) => d.name), ['Tom 12" (1)', 'Tom 12" (2)', 'Tom 12" (3)', 'Kick 22"']);
assert.deepEqual(drums.map((d) => d.id), ['Tom-12', 'Tom-12#2', 'Tom-12#3', 'Kick-22']);
assert.equal(drums[1].preset, presetOf('Tom-12'));

// Single drum of a size: no number. Empty kit: all presets. Old/unknown ids dropped.
assert.deepEqual(kitDrums(['Snare-14']).map((d) => d.name), ['Snare 14"']);
assert.equal(kitDrums([]).length, PRESETS.length);
assert.deepEqual(kitDrums(['Gong-40', 'Tom-10']).map((d) => d.id), ['Tom-10']);
console.log('ok kit');
