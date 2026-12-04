import { detectPitch, rms } from './pitch.js';
import { gaugeSvg } from './views.js';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const IN_TUNE_CENTS = 5;
const GAUGE_CENTS = 50;
const MIN_LEVEL = 0.001;  // absolute floor (~-60 dBFS): quiet phone mics with processing off still pass
const STALE_MS = 1000;    // dim the display after this much silence

// Adaptive volume gate: learns the room's background level (noise, mains hum) and only
// lets through sound clearly above it. Follows quieter levels at once; rises fast on
// unpitched sound but very slowly while a note rings, so sustained or bowed notes aren't cut.
export function levelGate(ratio = 2) {
  let floor = Infinity; // the first frame sets it: start from what the room sounds like, not an assumption
  return {
    open: (level) => level > Math.max(MIN_LEVEL, floor * ratio),
    learn(level, pitched) {
      const k = pitched ? 0.001 : 0.02;
      floor = level < floor ? level : floor * (1 - k) + level * k;
    },
  };
}

export const INSTRUMENTS = [
  { id: 'guitar', name: 'Guitar (standard)', notes: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  { id: 'guitar-dropd', name: 'Guitar (drop D)', notes: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  { id: 'bass', name: 'Bass (4-string)', notes: ['E1', 'A1', 'D2', 'G2'] },
  { id: 'bass5', name: 'Bass (5-string)', notes: ['B0', 'E1', 'A1', 'D2', 'G2'] },
  { id: 'ukulele', name: 'Ukulele', notes: ['G4', 'C4', 'E4', 'A4'] },
  { id: 'violin', name: 'Violin', notes: ['G3', 'D4', 'A4', 'E5'] },
  { id: 'chromatic', name: 'Chromatic (any note)', notes: [] },
];

// shortcut: A4 fixed at 440 Hz; add a reference-pitch setting if someone needs 432/442.
export function noteHz(note) {
  const [, name, oct] = note.match(/^([A-G]#?)(-?\d)$/);
  return 440 * 2 ** (((+oct + 1) * 12 + NAMES.indexOf(name) - 69) / 12);
}
export const cents = (hz, ref) => 1200 * Math.log2(hz / ref);
export function nearestNote(hz) {
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  return `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}
export function nearestString(hz, notes) {
  return notes.reduce((best, n) => (Math.abs(cents(hz, noteHz(n))) < Math.abs(cents(hz, noteHz(best))) ? n : best));
}
// Range to listen in: around the instrument's strings, or the whole musical range.
export function listenRange(notes) {
  if (!notes.length) return [30, 1500];
  const hz = notes.map(noteHz);
  return [Math.min(...hz) * 0.7, Math.max(...hz) * 1.5];
}

export function initStrings($, { load, save }) {
  let inst = INSTRUMENTS.find((i) => i.id === load('drumtune-instrument', 'guitar')) ?? INSTRUMENTS[0];
  let locked = null;        // string the user picked, or null = auto (nearest)
  let recent = [];          // last readings, for a steady display
  let lastHeard = 0;
  const gate = levelGate();

  $('instrument').replaceChildren(...INSTRUMENTS.map((i) => new Option(i.name, i.id)));
  $('instrument').value = inst.id;
  $('instrument').onchange = () => {
    inst = INSTRUMENTS.find((i) => i.id === $('instrument').value);
    save('drumtune-instrument', inst.id);
    locked = null;
    recent = [];
    drawButtons(null);
    show(null);
  };
  $('stringBtns').onclick = (e) => {
    const note = e.target.closest('[data-note]')?.dataset.note;
    if (!note) return;
    locked = locked === note ? null : note;
    drawButtons(null);
  };

  function drawButtons(active) {
    $('stringBtns').hidden = !inst.notes.length;
    $('stringBtns').replaceChildren(...inst.notes.map((n) => {
      const b = document.createElement('button');
      b.className = 'strBtn' + (n === active ? ' active' : '');
      b.dataset.note = n;
      b.textContent = n;
      b.setAttribute('aria-pressed', n === locked);
      return b;
    }));
    $('strMode').textContent = !inst.notes.length ? 'Play any note.'
      : locked ? `Locked to ${locked}. Tap it again for auto.` : 'Auto: nearest string. Tap a string to lock it.';
  }

  function setText(id, text) { if ($(id).textContent !== text) $(id).textContent = text; }

  function show(hz) {
    if (hz === null) {
      $('strGauge').innerHTML = gaugeSvg(null, IN_TUNE_CENTS, GAUGE_CENTS);
      $('strGauge').className = '';
      setText('strNote', '—');
      setText('strDetail', '');
      setText('strAdvice', 'Play a string');
      $('strAdvice').className = 'advice none';
      return;
    }
    const target = locked ?? (inst.notes.length ? nearestString(hz, inst.notes) : nearestNote(hz));
    const c = cents(hz, noteHz(target));
    const status = Math.abs(c) <= IN_TUNE_CENTS ? 'ok' : c < 0 ? 'low' : 'high';
    $('strGauge').innerHTML = gaugeSvg(c, IN_TUNE_CENTS, GAUGE_CENTS);
    $('strGauge').className = status;
    setText('strNote', target);
    setText('strDetail', `${hz.toFixed(1)} Hz · ${c > 0 ? '+' : ''}${c.toFixed(0)} cents`);
    setText('strAdvice', { ok: '✓ In tune', low: '▲ Tune up', high: '▼ Tune down' }[status]);
    $('strAdvice').className = 'advice ' + status;
    if ($('stringBtns').querySelector('.active')?.dataset.note !== target) drawButtons(target);
  }

  drawButtons(null);
  show(null);

  return {
    // Called with the latest mic samples while the Strings tab is open.
    update(samples, sampleRate, now) {
      const [min, max] = listenRange(inst.notes);
      const n = Math.min(samples.length, Math.ceil(sampleRate / min) * 2 + 1024);
      const win = samples.subarray(samples.length - n);
      const level = rms(win);
      const hz = gate.open(level) ? detectPitch(win, sampleRate, min, max) : null;
      gate.learn(level, hz !== null);
      if (hz !== null) {
        // New note (over a semitone away): start fresh, otherwise median of the last 5.
        if (recent.length && Math.abs(cents(hz, recent[recent.length - 1])) > 100) recent = [];
        recent = [...recent.slice(-4), hz];
        lastHeard = now;
        $('strings').classList.remove('stale');
        show([...recent].sort((a, b) => a - b)[recent.length >> 1]);
      } else if (now - lastHeard > STALE_MS) {
        $('strings').classList.add('stale');
      }
    },
  };
}
