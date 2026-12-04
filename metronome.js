const LOOKAHEAD = 0.1;   // seconds of clicks scheduled ahead on the audio clock
const TICK_MS = 25;      // how often the scheduler wakes up

// Returns the beats due before `until` and advances s = { nextTime, beat }.
export function dueBeats(s, until, bpm, beatsPerBar) {
  const out = [];
  while (s.nextTime < until) {
    out.push({ time: s.nextTime, beat: s.beat });
    s.nextTime += 60 / bpm;
    s.beat = (s.beat + 1) % beatsPerBar;
  }
  return out;
}

export function initMetronome($) {
  let ctx = null, timer = 0;
  const sched = { nextTime: 0, beat: 0 };
  const visual = []; // beats waiting to be shown, in time order

  const bpm = () => +$('bpm').value;
  const beatsPerBar = () => +$('beatsPerBar').value;

  function setBpm(v) {
    $('bpm').value = Math.min(300, Math.max(30, v));
    $('bpmValue').textContent = $('bpm').value;
  }
  function drawDots(active = -1) {
    $('dots').replaceChildren(...Array.from({ length: beatsPerBar() }, (_, i) => {
      const d = document.createElement('span');
      d.className = 'dot' + (i === 0 && beatsPerBar() > 1 ? ' accent' : '') + (i === active ? ' on' : '');
      return d;
    }));
  }

  function click(time, accent) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = accent ? 1600 : 1000;
    gain.gain.setValueAtTime(1, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.06);
  }

  function tick() {
    sched.beat %= beatsPerBar(); // beats per bar may have shrunk
    for (const b of dueBeats(sched, ctx.currentTime + LOOKAHEAD, bpm(), beatsPerBar())) {
      click(b.time, b.beat === 0 && beatsPerBar() > 1);
      visual.push(b);
    }
  }

  function draw() {
    if (!timer) return drawDots();
    let shown = null;
    while (visual.length && visual[0].time <= ctx.currentTime) shown = visual.shift();
    if (shown) drawDots(shown.beat);
    requestAnimationFrame(draw);
  }

  // shortcut: setInterval is throttled in background tabs, so clicks stop when the app is hidden; fine for a foreground metronome.
  async function start() {
    ctx ??= new AudioContext();
    await ctx.resume();
    sched.nextTime = ctx.currentTime + 0.05;
    sched.beat = 0;
    visual.length = 0;
    timer = setInterval(tick, TICK_MS);
    tick();
    $('metroToggle').textContent = 'Stop';
    requestAnimationFrame(draw);
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    $('metroToggle').textContent = 'Start';
  }

  $('bpm').oninput = () => setBpm(bpm());
  $('bpmDown').onclick = () => setBpm(bpm() - 1);
  $('bpmUp').onclick = () => setBpm(bpm() + 1);
  $('beatsPerBar').onchange = () => drawDots();
  $('metroToggle').onclick = () => (timer ? stop() : start());
  drawDots();

  return { stop, isRunning: () => !!timer };
}
