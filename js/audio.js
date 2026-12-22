// Muzică originală, generată din cod: orgă lentă, un puls ca de ceas și mult ecou.
const CHORDS = [ // [bas, note de orgă, note pentru arpegiu] în numere MIDI
  [38, [50, 57, 62, 65], [74, 69, 76, 69, 77, 69]],
  [34, [53, 58, 62, 69], [74, 70, 77, 70, 81, 70]],
  [41, [53, 60, 64, 69], [72, 69, 76, 69, 79, 69]],
  [36, [52, 55, 60, 67], [74, 67, 76, 67, 79, 67]],
];
const BEAT = .5, BEATS = 12;
const hz = m => 440 * 2 ** ((m - 69) / 12);

export function createAudio() {
  let ctx, master, music, wet, filter, organ, noise, next = 0, beat = 0, muted = false;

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
  function schedule() {
    if (ctx.state !== 'running') return;
    if (next < ctx.currentTime) next = ctx.currentTime + .05;
    while (next < ctx.currentTime + .6) {
      const bar = Math.floor(beat / BEATS), inBar = beat % BEATS, [bass, pad, arp] = CHORDS[bar % 4];
      if (!inBar) {
        const dur = BEAT * BEATS + 1.6;
        tone(hz(bass), next, dur, .2, 1.5); tone(hz(bass + 12), next, dur, .07, 1.8, organ);
        pad.forEach(m => tone(hz(m), next, dur, .05, 2.2, organ));
      }
      // Arpegiul apare după prima tură de acorduri și crește la fiecare tură.
      const lift = Math.min(1, Math.max(0, (bar - 2) / 8));
      if (lift) tone(hz(arp[inBar % 6]), next, .95, .035 + .04 * lift, .03, organ);
      if (bar >= 6 && inBar % 2 === 0) tone(hz(arp[inBar % 6] + 12), next, 1.3, .018, .05);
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
    whoosh() { if (ctx) { hiss(ctx.currentTime, 1.9, .5, 180, 'lowpass', 5200); tone(hz(26), ctx.currentTime, 3, .4, .3); } },
    powerCut() { if (ctx) { hiss(ctx.currentTime, .5, .3, 2400, 'bandpass', 200); tone(hz(29), ctx.currentTime, 2.4, .35, .02); } },
  };
}
