import { PRESETS } from './presets.js';

// Kit entry ids: the preset id for the first drum of a size, then "Tom-12#2", "Tom-12#3"...
// The first keeps the plain preset id, so targets saved by older versions still apply.
export const presetOf = (id) => PRESETS.find((p) => p.id === id.split('#')[0]);

export function addToKit(kit, presetId) {
  let id = presetId, n = 1;
  while (kit.includes(id)) id = `${presetId}#${++n}`;
  return [...kit, id];
}

// Drums for the dropdown, in preset order; duplicates numbered "Tom 12" (1)", "(2)".
// Empty kit = every preset.
export function kitDrums(kit) {
  const ids = (kit.length ? kit : PRESETS.map((p) => p.id)).filter(presetOf);
  const order = (id) => PRESETS.indexOf(presetOf(id)) * 1000 + (+id.split('#')[1] || 1);
  const sorted = [...ids].sort((a, b) => order(a) - order(b));
  return sorted.map((id) => {
    const preset = presetOf(id);
    const same = sorted.filter((x) => presetOf(x) === preset);
    return { id, preset, name: same.length > 1 ? `${preset.name} (${same.indexOf(id) + 1})` : preset.name };
  });
}
