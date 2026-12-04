// Lug pitch targets in Hz (what the app reads when you tap ~2-3 cm from a lug).
// shortcut: starter values, roughly 1.5x common fundamental ranges; calibrate on a real kit and edit here.
const p = (kind, size, lugs, low, mid, high) => ({
  id: `${kind}-${size}`, name: `${kind} ${size}"`, lugs, low, mid, high,
  searchMin: Math.round(low * 0.75), searchMax: Math.round(high * 1.3),
});

// Any drum (conga, djembe, timbale...): no preset target, wide search range.
export const FREE = { id: 'free', name: 'Free tuning (any drum)', lugs: 6, low: null, mid: null, high: null, searchMin: 40, searchMax: 1000 };

export const PRESETS = [
  p('Tom', 8, 6, 300, 360, 420),
  p('Tom', 10, 6, 248, 293, 338),
  p('Tom', 12, 6, 210, 248, 285),
  p('Tom', 13, 6, 188, 225, 263),
  p('Tom', 14, 8, 158, 188, 218),
  p('Tom', 16, 8, 135, 158, 180),
  p('Tom', 18, 8, 113, 135, 158),
  p('Snare', 13, 10, 330, 390, 450),
  p('Snare', 14, 10, 300, 360, 420),
  p('Kick', 18, 8, 90, 105, 120),
  p('Kick', 20, 8, 83, 95, 108),
  p('Kick', 22, 10, 75, 86, 98),
  p('Kick', 24, 10, 68, 78, 90),
];
