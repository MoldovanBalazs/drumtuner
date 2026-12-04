// SVG builders for the tuner screen. Pure: data in, markup string out.
export const GAUGE_RANGE_HZ = 20; // needle hits the end stop at ±20 Hz off target

const pt = (cx, cy, r, deg) => {
  const a = (deg * Math.PI) / 180; // 0° = straight up, clockwise
  return [+(cx + r * Math.sin(a)).toFixed(2), +(cy - r * Math.cos(a)).toFixed(2)];
};
const arc = (cx, cy, r, from, to) => {
  const [x1, y1] = pt(cx, cy, r, from), [x2, y2] = pt(cx, cy, r, to);
  return `M${x1} ${y1} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
};

// Where to tap for lug i of n: just inside the head, towards the lug.
export const lugSpot = (i, n) => pt(150, 150, 92, (360 / n) * i);

export function lugStatus(hz, target, tolerance) {
  if (hz === null) return 'none';
  if (target === null) return 'read'; // free tuning without a target: show the value only
  const d = hz - target;
  return Math.abs(d) <= tolerance ? 'ok' : d > 0 ? 'high' : 'low';
}

// lugs: array of Hz|null. Lug 1 at the top, numbered clockwise.
export function drumFaceSvg(lugs, current, target, tolerance) {
  const c = 150, n = lugs.length;
  const items = lugs.map((hz, i) => {
    const deg = (360 / n) * i;
    const [lx, ly] = pt(c, c, 128, deg);
    const [tx, ty] = lugSpot(i, n);
    const status = lugStatus(hz, target, tolerance);
    const sel = i === current;
    const label = `Lug ${i + 1}${hz === null ? ', no reading' : `, ${hz.toFixed(1)} Hz${{ ok: ', in tune', high: ', too high', low: ', too low', read: '' }[status]}`}`;
    return `<g class="lug ${status}${sel ? ' sel' : ''}" data-lug="${i}" role="button" tabindex="0" aria-pressed="${sel}" aria-label="${label}">
      <circle cx="${lx}" cy="${ly}" r="17"/>
      <text x="${lx}" y="${ly}" class="num">${i + 1}</text>
      ${sel ? `<circle cx="${tx}" cy="${ty}" r="7" class="spot"/>` : ''}
      ${hz === null ? '' : `<text x="${tx}" y="${ty + (sel ? 17 : 0)}" class="val">${hz.toFixed(0)}</text>`}
    </g>`;
  }).join('');
  return `<svg viewBox="0 0 300 300" class="drum" aria-label="Drum head, select a lug">
    <circle cx="${c}" cy="${c}" r="128" class="rim"/>
    <circle cx="${c}" cy="${c}" r="112" class="head"/>
    ${items}
  </svg>`;
}

// diff: Hz off target (null = no reading yet).
// range: end stop of the scale (±), in the same unit as diff and tolerance (Hz for drums, cents for strings).
export function gaugeSvg(diff, tolerance, range = GAUGE_RANGE_HZ) {
  const c = 150, cy = 150, r = 120;
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  const ang = diff === null ? 0 : clamp(diff / range) * 90;
  const okDeg = (tolerance / range) * 90;
  const ticks = [-1, -0.5, 0, 0.5, 1].map((f) => f * range).map((v) => {
    const d = (v / range) * 90;
    const [x1, y1] = pt(c, cy, r + 6, d), [x2, y2] = pt(c, cy, r + 16, d);
    const [lx, ly] = pt(c, cy, r + 31, d);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="tick"/><text x="${lx}" y="${ly}" class="tickval">${v > 0 ? '+' : ''}${v}</text>`;
  }).join('');
  const [nx, ny] = pt(c, cy, r - 10, ang);
  return `<svg viewBox="-18 -16 336 181" class="gauge" aria-hidden="true">
    <path d="${arc(c, cy, r, -90, -okDeg)}" class="zone low"/>
    <path d="${arc(c, cy, r, okDeg, 90)}" class="zone high"/>
    <path d="${arc(c, cy, r, -okDeg, okDeg)}" class="zone ok"/>
    ${ticks}
    ${diff === null ? '' : `<line x1="${c}" y1="${cy}" x2="${nx}" y2="${ny}" class="needle"/>`}
    <circle cx="${c}" cy="${cy}" r="7" class="hub"/>
  </svg>`;
}
