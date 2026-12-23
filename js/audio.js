// Muzică originală, generată din cod: orgă lentă, un puls ca de ceas și mult ecou.
const CHORDS = [ // [bas, note de orgă, note pentru arpegiu] în numere MIDI
  [38, [50, 57, 62, 65], [74, 69, 76, 69, 77, 69]],
  [34, [53, 58, 62, 69], [74, 70, 77, 70, 81, 70]],
  [41, [53, 60, 64, 69], [72, 69, 76, 69, 79, 69]],
  [36, [52, 55, 60, 67], [74, 67, 76, 67, 79, 67]],
];
// Saturn: acorduri mai luminoase și clopoței.
const SATURN = [
  [41, [57, 60, 64, 67], [76, 72, 79, 84, 79, 72]],
  [43, [55, 59, 62, 66], [74, 71, 78, 83, 78, 71]],
  [40, [55, 59, 64, 67], [76, 71, 79, 83, 79, 71]],
  [45, [57, 60, 64, 71], [76, 72, 83, 88, 83, 72]],
];
const BEAT = .5, BEATS = 12;
const hz = m => 440 * 2 ** ((m - 69) / 12);

export function createAudio() {
  let ctx, master, music, wet, filter, organ, noise, rumble, next = 0, beat = 0, muted = false, energy = -1, style = 'mars';

  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : .8;
    const limiter = ctx.createDynamicsCompressor(); master.connect(limiter).connect(ctx.destination);
    const len = ctx.sampleRate * 4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6; }
    const reverb = ctx.createConvolver(); reverb.buffer = ir;
    wet = ctx.createGain(); wet.gain.value = .55; wet.connect(reverb).connect(master);
    filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900; filter.Q.value = .3;
    music = ctx.createGain(); music.gain.value = .5;
    filter.connect(music); music.connect(master); music.connect(wet);
    organ = ctx.createPeriodicWave(new Float32Array(10), new Float32Array([0, 1, .55, .28, .3, .05, .14, 0, .12, .02]));
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const low = ctx.createBufferSource(), lf = ctx.createBiquadFilter(); rumble = ctx.createGain(); rumble.gain.value = 0;
    low.buffer = noise; low.loop = true; lf.frequency.value = 95; low.connect(lf).connect(rumble).connect(master); low.start();
    next = ctx.currentTime + .1;
    setInterval(schedule, 120);
  }
  function tone(freq, t, dur, vol, attack, wave) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    if (wave) o.setPeriodicWave(wave); o.frequency.value = freq; o.detune.value = Math.random() * 8 - 4;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, Math.max(t + attack, t + dur * .6)); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(filter); o.start(t); o.stop(t + dur + .05);
  }
  function hiss(t, dur, vol, freq, type = 'lowpass', to) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f).connect(g); g.connect(master); g.connect(wet); s.start(t, Math.random()); s.stop(t + dur);
  }
  // Lovitură joasă: tobă mare sau explozie, după cât durează.
  function thump(t, vol, from, to, dur) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur * .7);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(master); g.connect(wet); o.start(t); o.stop(t + dur);
  }
  // Stratul de acțiune din niveluri: tobe și un motiv grav, tot mai dense spre final.
  function bells(inBar, bass, pad, arp) {
    if (inBar % 6 === 0) thump(next, .5 + energy * .15, 84, 30, .9);
    if (energy > .3 && inBar % 3 === 2) thump(next + BEAT / 2, .24, 120, 60, .25);
    if (energy > .55 && inBar % 2) hiss(next, .09, .05, 6500, 'highpass');
    const n = energy > .5 ? 4 : 2;
    for (let i = 0; i < n; i++) { const m = arp[(inBar * n + i) % 6] + (i % 2 ? 12 : 0); tone(hz(m), next + i * BEAT / n, .9, .05 - i * .006, .004); }
    tone(hz(bass + 12), next, .42, .09 + energy * .04, .02); if (inBar % 3 === 0) pad.forEach(m => tone(hz(m), next, 1.9, .03 + energy * .03, .3, organ));
    if (!inBar) hiss(next, 2.4, .05, 7000, 'highpass');
  }
  function action(inBar, bass, pad, arp) {
    if (style === 'saturn') { bells(inBar, bass, pad, arp); return; }
    const accent = inBar % 3 === 0;
    if (accent) { thump(next, .42 + energy * .2, 105, 38, .5); hiss(next, .12, .07, 900); }
    if (energy > .3 && inBar % 3 === 2) thump(next + BEAT / 2, .3, 90, 42, .35);
    if (energy > .6) thump(next + BEAT * .75, .2, 140, 70, .2);
    for (let i = 0; i < 4; i++) tone(hz(bass + 12 + (i === 2 ? 7 : i === 3 ? 12 : 0)), next + i * BEAT / 4, .16, (i ? .05 : .085) + energy * .025, .01, organ);
    if (!inBar) { thump(next, .7, 70, 26, 1.6); hiss(next, 1.6, .07, 5000, 'highpass'); }
    if (inBar === 0 || inBar === 6) pad.forEach(m => tone(hz(m), next, 3, .045 + energy * .035, .25, organ));
    if (energy > .45 && inBar % 6 === 0) tone(hz(pad[3] + 12), next, 2.8, .05, .2, organ);
  }
  function schedule() {
    if (ctx.state !== 'running') return;
    if (next < ctx.currentTime) next = ctx.currentTime + .05;
    while (next < ctx.currentTime + .6) {
      const bar = Math.floor(beat / BEATS), inBar = beat % BEATS, [bass, pad, arp] = (energy >= 0 && style === 'saturn' ? SATURN : CHORDS)[bar % 4];
      if (!inBar) {
        const dur = BEAT * BEATS + 1.6;
        tone(hz(bass), next, dur, .2, 1.5); tone(hz(bass + 12), next, dur, .07, 1.8, organ);
        pad.forEach(m => tone(hz(m), next, dur, .05, 2.2, organ));
      }
      // Arpegiul apare după prima tură de acorduri și crește la fiecare tură.
      const lift = Math.min(1, Math.max(energy >= 0 ? .7 : 0, (bar - 2) / 8));
      if (lift) tone(hz(arp[inBar % 6]), next, .95, .035 + .04 * lift, .03, organ);
      if (bar >= 6 && inBar % 2 === 0) tone(hz(arp[inBar % 6] + 12), next, 1.3, .018, .05);
      if (energy >= 0) action(inBar, bass, pad, arp);
      hiss(next, .04, inBar % 2 ? .012 : .022, 3200, 'bandpass');
      next += BEAT; beat++;
    }
  }
  return {
    start() { if (!ctx) init(); ctx.resume(); },
    pause(p) { if (ctx) p ? ctx.suspend() : ctx.resume(); },
    mute(m) { muted = m; if (ctx) master.gain.setTargetAtTime(m ? 0 : .8, ctx.currentTime, .1); },
    // 0 = pe coridor, 1 = în fața ușii, 2 = pe planetă
    intensity(level) {
      if (!ctx) return;
      filter.frequency.setTargetAtTime([900, 2600, 5200][level], ctx.currentTime, .8);
      music.gain.setTargetAtTime([.5, .68, .8][level], ctx.currentTime, .8);
    },
    step() { if (ctx) hiss(ctx.currentTime, .09, .13, 420); },
    // Progresul în nivel (0-1); null oprește stratul de acțiune.
    run(p, name = 'mars') {
      style = name;
      const on = p !== null; if (ctx && on && energy < 0) { beat = 0; next = ctx.currentTime + .1; }
      energy = on ? p : -1; if (ctx) rumble.gain.setTargetAtTime(on ? .12 + p * .3 : 0, ctx.currentTime, .4);
    },
    boom(v = .5) { if (ctx) { const t = ctx.currentTime; thump(t, v, 80, 24, 1.1); hiss(t, 1.3, v * .8, 1100, 'lowpass', 60); } },
    crack() { if (ctx) for (let i = 0; i < 4; i++) hiss(ctx.currentTime + i * .05 + Math.random() * .03, .07, .22, 1500 + Math.random() * 1500, 'bandpass'); },
    // Notă scurtă, tot mai înaltă cu fiecare obstacol evitat la limită.
    dodge(n) { if (ctx) { const scale = [0, 2, 4, 7, 9], k = Math.min(n - 1, 11), m = 74 + scale[k % 5] + 12 * Math.floor(k / 5); tone(hz(m), ctx.currentTime, .3, .09, .005); tone(hz(m + 7), ctx.currentTime + .06, .35, .06, .005); } },
    jump() { if (ctx) hiss(ctx.currentTime, .22, .12, 500, 'bandpass', 1800); },
    hit() { if (ctx) { thump(ctx.currentTime, .8, 190, 34, .5); hiss(ctx.currentTime, .4, .5, 2600, 'lowpass', 200); } },
    whoosh(v = 1) { if (ctx) { hiss(ctx.currentTime, 1.9 * Math.sqrt(v), .5 * v, 180, 'lowpass', 5200); tone(hz(26), ctx.currentTime, 3 * v, .4 * v, .3 * v); } },
    powerCut() { if (ctx) { hiss(ctx.currentTime, .5, .3, 2400, 'bandpass', 200); tone(hz(29), ctx.currentTime, 2.4, .35, .02); } },
  };
}
