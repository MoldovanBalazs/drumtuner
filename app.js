import { PRESETS, FREE } from './presets.js';
import { detectPeak, rms } from './pitch.js';
import { initMetronome } from './metronome.js';
import { initStrings } from './strings.js';
import { drumFaceSvg, gaugeSvg, lugStatus, lugSpot } from './views.js';
import { addToKit, kitDrums, presetOf } from './kit.js';

const FFT_SIZE = 16384;   // ~2.9 Hz bins at 48 kHz, ~340 ms window
const READ_DELAY = 250;   // ms after the tap: centres the window on the ring, past the stick attack
const LOCKOUT = 600;      // ms before another tap counts
const IN_TUNE_HZ = 2;
const STRINGS_EVERY_MS = 66; // string pitch updates ~15x/s: enough for a steady needle, light on the CPU

const $ = (id) => document.getElementById(id);
const newHead = (n, target) => ({ lugs: Array(n).fill(null), current: 0, target });
// Saved on the device. Private mode or full storage: keep working in memory.
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* in memory only */ }
}

// Custom targets, keyed by drum/level/head (free tuning has no level).
const saved = load('drumtune-targets', {});
const persist = () => save('drumtune-targets', saved);
const isFree = () => state.drum === FREE_DRUM;
const savedKey = (head) => (isFree() ? `free/${head}` : `${state.drum.id}/${state.level}/${head}`);
function defaultTarget(head) { return saved[savedKey(head)] ?? presetTarget(); }

// My kit: kit entry ids (see kit.js), duplicates allowed. Empty = show all presets.
const FREE_DRUM = { id: 'free', preset: FREE, name: FREE.name };
let kit = [].concat(load('drumtune-kit', [])).filter((id) => typeof id === 'string' && presetOf(id));
const drumList = () => [...kitDrums(kit), FREE_DRUM];
const preset = () => state.drum.preset;

const state = { drum: drumList().find((d) => d.id === 'Tom-12') ?? drumList()[0], level: 'mid', head: 'batter', heads: {} };

$('kitAdd').replaceChildren(new Option('+ Add drum…', ''), ...PRESETS.map((p) => new Option(p.name, p.id)));
$('kitAdd').onchange = () => {
  if (!$('kitAdd').value) return;
  setKit(addToKit(kit, $('kitAdd').value));
  $('kitAdd').value = '';
};
$('kitList').onclick = (e) => {
  const id = e.target.closest('[data-remove]')?.dataset.remove;
  if (id) setKit(kit.filter((k) => k !== id));
};

function setKit(next) {
  kit = next;
  save('drumtune-kit', kit);
  fillDrumSelect();
}

function fillDrumSelect() {
  const list = drumList();
  $('drum').replaceChildren(...list.map((d) => new Option(d.name, d.id)));
  $('kitList').replaceChildren(...(kit.length ? kitDrums(kit) : []).map((d) => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.dataset.remove = d.id;
    b.setAttribute('aria-label', `Remove ${d.name} from kit`);
    b.textContent = `${d.name} ✕`;
    return b;
  }));
  $('kitSummary').textContent = kit.length ? `My kit (${kit.length} drum${kit.length > 1 ? 's' : ''})` : 'My kit (showing all drums)';
  const same = list.find((d) => d.id === state.drum.id);
  if (same) state.drum = same; // names may be renumbered
  else { state.drum = list[0]; resetLugs(preset().lugs); }
  $('drum').value = state.drum.id;
}
fillDrumSelect();
resetLugs(preset().lugs);

$('drum').onchange = () => {
  state.drum = drumList().find((d) => d.id === $('drum').value);
  resetLugs(preset().lugs);
};
$('lugCount').onchange = () => resetLugs(Math.min(16, Math.max(3, +$('lugCount').value || 6)));
for (const r of document.querySelectorAll('input[name=level]')) {
  // Level loads each head's saved target, or the preset; resonant defaults equal to batter.
  r.onchange = () => { state.level = r.value; for (const [name, h] of Object.entries(state.heads)) h.target = defaultTarget(name); render(); };
}
for (const r of document.querySelectorAll('input[name=head]')) r.onchange = () => { state.head = r.value; render(); };
function setTarget(v) {
  head().target = v;
  saved[savedKey(state.head)] = v;
  persist();
  render();
}
$('target').onchange = () => {
  const v = +$('target').value;
  if ($('target').value === '' && isFree()) $('resetTarget').click(); // free tuning: empty = no target
  else if (v >= 20 && v <= 1000) setTarget(v);
  else render();
};
$('useReading').onclick = () => setTarget(+head().lugs[head().current].toFixed(1));
$('resetTarget').onclick = () => {
  delete saved[savedKey(state.head)];
  persist();
  head().target = presetTarget();
  render();
};
$('clear').onclick = () => { const h = head(); h.lugs.fill(null); h.current = 0; render(); };
for (const b of document.querySelectorAll('.micStart')) b.onclick = start;

const metronome = initMetronome($);
const strings = initStrings($, { load, save });
function showTab(name) {
  for (const t of ['tuner', 'strings', 'metronome']) {
    $(t).hidden = t !== name;
    $('tab' + t[0].toUpperCase() + t.slice(1)).setAttribute('aria-selected', t === name);
  }
  if (name !== 'metronome') metronome.stop(); // the mic would hear the clicks
}
$('tabTuner').onclick = () => showTab('tuner');
$('tabStrings').onclick = () => showTab('strings');
$('tabMetronome').onclick = () => showTab('metronome');

function presetTarget() { return preset()[state.level]; }
function head() { return state.heads[state.head]; }
function fmtDiff(d) { return `${d > 0 ? '+' : ''}${d.toFixed(1)}`; }

function resetLugs(n) {
  state.heads = { batter: newHead(n, defaultTarget('batter')), resonant: newHead(n, defaultTarget('resonant')) };
  $('lugCount').value = n;
  render();
}

// Search around the preset range, widened to cover a custom target.
// Free tuning: whole drum range, or around the target once one is set.
function searchRange() {
  const t = head().target;
  if (isFree()) return t ? [t * 0.6, t * 1.6] : [FREE.searchMin, FREE.searchMax];
  return [Math.min(preset().searchMin, t * 0.75), Math.max(preset().searchMax, t * 1.3)];
}

function render() {
  const h = head();
  if (document.activeElement !== $('target')) $('target').value = h.target ?? '';
  $('target').placeholder = isFree() ? 'none' : '';
  $('resetTarget').hidden = !(savedKey(state.head) in saved);
  $('resetTarget').textContent = isFree() ? 'Clear target' : 'Use preset';
  $('levelSet').hidden = isFree();
  $('useReading').hidden = h.lugs[h.current] === null || h.lugs[h.current] === h.target;
  $('drumFace').innerHTML = drumFaceSvg(h.lugs, h.current, h.target, IN_TUNE_HZ);

  const hz = h.lugs[h.current];
  const diff = hz === null || h.target === null ? null : hz - h.target;
  const status = lugStatus(hz, h.target, IN_TUNE_HZ);
  $('gauge').innerHTML = gaugeSvg(diff, IN_TUNE_HZ);
  $('gauge').className = status;
  $('hz').textContent = hz === null ? '—' : hz.toFixed(1);
  $('diff').textContent = h.target === null ? 'No target: type one, or tune a lug by ear and use its reading'
    : diff === null ? `target ${h.target} Hz` : `${fmtDiff(diff)} Hz from ${h.target}`;
  const lug = `lug ${h.current + 1}`;
  $('advice').className = 'advice ' + status;
  $('advice').textContent = {
    none: `Tap the drum near ${lug}`,
    read: `${lug[0].toUpperCase() + lug.slice(1)}: ${hz?.toFixed(1)} Hz`,
    ok: `✓ ${lug[0].toUpperCase() + lug.slice(1)} in tune`,
    low: `▲ Tighten ${lug} (${Math.abs(diff).toFixed(1)} Hz to go)`,
    high: `▼ Loosen ${lug} (${Math.abs(diff).toFixed(1)} Hz to go)`,
  }[status];

  const read = h.lugs.filter((x) => x !== null);
  $('spread').textContent = read.length > 1
    ? `Spread between lugs: ${(Math.max(...read) - Math.min(...read)).toFixed(1)} Hz` : '';
}

function onReading(hz) {
  if (hz === null) {
    $('hint').textContent = 'No clear pitch. Tap again, or the drum is far from the target.';
    return;
  }
  // Stay on the selected lug: tap, adjust, tap again until it's green.
  $('hint').textContent = '';
  head().lugs[head().current] = hz;
  render();
}

function selectLug(el) {
  const g = el.closest('[data-lug]');
  if (!g) return;
  head().current = +g.dataset.lug;
  render();
  $('drumFace').querySelector(`[data-lug="${g.dataset.lug}"]`).focus();
}
$('drumFace').onclick = (e) => selectLug(e.target);
$('drumFace').onkeydown = (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectLug(e.target); }
};

// Rings spreading over the head from the tap spot; louder hit = stronger rings.
function ripple(level) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const h = head();
  const [x, y] = lugSpot(h.current, h.lugs.length);
  const strength = Math.min(1, 0.4 + level * 4);
  for (let i = 0; i < 3; i++) {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', x);
    c.setAttribute('cy', y);
    c.setAttribute('r', 8);
    c.setAttribute('class', 'ripple');
    c.style.animationDelay = `${i * 140}ms`;
    c.style.setProperty('--strength', strength);
    c.onanimationend = () => c.remove();
    $('ripples').append(c);
  }
}

// Mic messages go to both tuners, whichever the user started from.
function micMessage(text) { $('hint').textContent = $('strHint').textContent = text; }

async function start() {
  if (!navigator.mediaDevices?.getUserMedia) {
    micMessage('Microphone needs HTTPS (or localhost) and a modern browser.');
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    micMessage(`Microphone blocked: ${e.message}`);
    return;
  }
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = FFT_SIZE;
  analyser.smoothingTimeConstant = 0;
  ctx.createMediaStreamSource(stream).connect(analyser);
  for (const b of document.querySelectorAll('.micStart')) b.hidden = true;
  $('hint').textContent = 'Tap the drum near the highlighted lug.';
  $('strHint').textContent = '';

  const time = new Float32Array(FFT_SIZE);
  const freq = new Float32Array(FFT_SIZE / 2);
  let floor = 0.001, pendingAt = 0, lockUntil = 0, stringsAt = 0;

  (function loop() {
    const now = performance.now();
    analyser.getFloatTimeDomainData(time);
    const level = rms(time, FFT_SIZE - 1024);
    if (!$('strings').hidden && now >= stringsAt) {
      stringsAt = now + STRINGS_EVERY_MS;
      strings.update(time, ctx.sampleRate, now);
    }
    if ($('tuner').hidden) {
      pendingAt = 0; // not tuning drums: ignore taps (incl. metronome clicks)
    } else if (pendingAt && now >= pendingAt) {
      pendingAt = 0;
      analyser.getFloatFrequencyData(freq);
      const [min, max] = searchRange();
      onReading(detectPeak(freq, ctx.sampleRate, FFT_SIZE, min, max));
    } else if (!pendingAt && now > lockUntil && level > Math.max(floor * 3, 0.01)) {
      pendingAt = now + READ_DELAY;
      lockUntil = now + LOCKOUT;
      ripple(level);
    } else if (!pendingAt && now > lockUntil) {
      floor = floor * 0.95 + level * 0.05;
    }
    $('meter').value = Math.min(1, level * 10);
    requestAnimationFrame(loop);
  })();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
