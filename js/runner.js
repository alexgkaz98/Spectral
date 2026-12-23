import * as THREE from 'three';
import { createChild } from './child.js';
import { createCinema } from './cinema.js';
import { createMars } from './mars.js';
import { createSaturn } from './saturn.js';
import { R, clamp, color, damp, lerp, pick, smooth } from './noise.js';

// Motorul de alergare, comun tuturor planetelor. Decorul și obstacolele vin din fișierul fiecărei planete.
const WORLDS = { marte: createMars, saturn: createSaturn };
export const LEVELS = [
  // first = metrii până la primul obstacol, space = pauza dintre obstacole, burst = cât de des vin în serie
  { name: 'Ușor', speed: .82, space: 1.4, first: 50, burst: 0, hard: p => p * .75 },
  { name: 'Mediu', speed: 1, space: .88, first: 40, burst: .35, hard: p => .2 + p * .8 },
  { name: 'Greu', speed: 1.18, space: .66, first: 36, burst: .5, hard: p => .42 + p * .6 },
];
const LENGTH = 950, LANE = 1.95, ROW = 3, ROWS = 46, LIVES = 3;

export function createRunner({ renderer, planet, light = false, audio, calm, onHud, onEnd, onCaption, onCinematic }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .1, 520), s = {}, time = { value: 0 }, camPos = new THREE.Vector3();
  let events = [], decor = [], falling = [], gaps = new Map(), level = LEVELS[1], aspect = 1;
  const laneX = l => (l - 1) * LANE;
  const kit = {
    scene, light, calm, audio, s, time, laneX, LANE, ROW, eye: camPos, fall: f => falling.push(f),
    breakable(c, mat) { const m = new THREE.Mesh(c.geo, mat); m.userData.cluster = c; return m; },
    // Obstacolul de pe banda copilului, dacă îl atinge acum.
    laneHit: (e, ahead, reach, height) => (Math.abs(ahead) < reach && s.y < height ? e.meshes.find(m => m.userData.lane !== undefined && Math.abs(laneX(m.userData.lane) - s.x) < 1.05) : undefined),
    get pace() { return level.speed; },
  };
  const world = WORLDS[planet.id](kit), { fx, types } = world, AIR = 2 * world.jump / world.gravity;
  scene.fog = new THREE.Fog(world.fog.color, world.fog.near, world.fog.far); scene.background = world.fog.color;

  const { lights } = world, sun = new THREE.DirectionalLight(...lights.sun), rim = new THREE.DirectionalLight(...lights.rim);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(light ? 768 : 1024); sun.shadow.bias = -.002; sun.shadow.normalBias = .04;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 26, bottom: -16, near: 1, far: 80 });
  scene.add(sun, sun.target, rim, rim.target, new THREE.HemisphereLight(lights.sky, lights.ground, lights.ambient));

  const slabs = new THREE.InstancedMesh(world.slab.geo, world.slab.mat, ROWS * 3); slabs.renderOrder = -1; slabs.receiveShadow = true; slabs.frustumCulled = false; scene.add(slabs);
  const rows = Array.from({ length: ROWS }, () => ({ idx: -1, s: [0, 1, 2].map(() => ({})) })), dummy = new THREE.Object3D(), tint = new THREE.Color();

  // --- ușa de la final ---
  const gate = new THREE.Group(); {
    const glow = new THREE.MeshBasicMaterial({ color: color(world.gate).multiplyScalar(3), fog: false });
    for (const [w, h, x, y] of [[.16, 4.6, -1.5, 2.3], [.16, 4.6, 1.5, 2.3], [3.16, .16, 0, 4.6]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, .3), glow); b.position.set(x, y, 0); gate.add(b); }
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(3, 4.6), new THREE.MeshBasicMaterial({ color: color(world.gate).multiplyScalar(1.4), transparent: true, opacity: .55, side: THREE.DoubleSide, fog: false }));
    veil.position.y = 2.3; gate.add(veil); const l = new THREE.PointLight(world.gate, 30, 22, 1.5); l.position.set(0, 2.5, 1.5); gate.add(l);
  }
  gate.position.z = -LENGTH; scene.add(gate);

  const child = createChild({ explorer: true, ...world.suit }); child.root.scale.setScalar(1.3); scene.add(child.root);
  child.root.traverse(o => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });

  // --- starea jocului ---
  const camLook = new THREE.Vector3(), wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
  const progress = () => clamp(s.d / LENGTH, 0, 1), speedAt = d => (12 + 6.5 * clamp(d / LENGTH, 0, 1)) * level.speed;
  const hud = () => onHud({ lives: s.lives, progress: progress() });

  function reset(pickLevel = 1) {
    level = LEVELS[pickLevel];
    for (const e of [...events, ...decor]) for (const m of e.meshes) scene.remove(m);
    falling.forEach(f => scene.remove(f.m)); events = []; decor = []; falling = []; gaps = new Map(); fx.clear();
    Object.assign(s, { mode: 'run', d: 0, x: 0, lane: 1, y: 0, vy: 0, air: false, want: 0, lives: LIVES, safe: 0, slow: 0, speed: 0, clock: 0, t: 0,
      nextEvent: level.first, pause: 1, burst: 0, rest: false, moved: -9, streak: 0, nextDecor: 14, last: '', repeat: 0, told: false, pain: 0, wide: null, over: false });
    rows.forEach(r => { r.idx = -1; }); child.root.visible = true; child.root.rotation.set(0, 0, 0);
    camPos.set(3.4, .7, -7.5); camLook.set(0, 1.3, 0); world.reset(); layout(0); audio.run(0, world.sound); hud();
  }

  // --- dalele drumului ---
  function setRow(row, idx) {
    row.idx = idx; const mask = gaps.get(idx) || 0;
    row.s.forEach((q, l) => {
      Object.assign(q, { state: 0, y: R(.03), vy: 0, rx: 0, rz: 0, wx: 0, wz: 0, gap: !!(mask >> l & 1), delay: .35 + Math.random() * 1.1, dirty: true });
      slabs.setColorAt((idx % ROWS) * 3 + l, world.slab.paint(tint, .78 + Math.random() * .35));
    });
    slabs.instanceColor.needsUpdate = true;
  }
  function drop(q, kick = 0) { if (q.state < 2) Object.assign(q, { state: 2, vy: kick, wx: R(1.6), wz: R(1.6) }); }
  const slabAt = (d, x) => { const idx = Math.floor(d / ROW), row = rows[idx % ROWS]; return row.idx === idx ? row.s[clamp(Math.round(x / LANE) + 1, 0, 2)] : null; };
  function layout(dt) {
    const first = Math.max(0, Math.floor(s.d / ROW) - 5); let moved = false;
    for (let k = 0; k < ROWS; k++) {
      const idx = first + k, slot = idx % ROWS, row = rows[slot]; if (row.idx !== idx) setRow(row, idx);
      const ahead = idx * ROW - s.d, z = -idx * ROW - ROW / 2;
      for (let l = 0; l < 3; l++) {
        const q = row.s[l], at = s.speed * (1.15 + q.delay * .55);
        if (q.gap && q.state === 0 && ahead < at + 9) q.state = 1;
        if (q.gap && q.state === 1 && ahead < at) { drop(q, 1.5); world.slabFx(laneX(l), z, true); if (l === 1) { audio.boom(.35); fx.shake = Math.max(fx.shake, .3); } }
        if (ahead < -ROW - .15 - q.delay * .4 && q.state < 2 && idx * ROW < LENGTH - 3) { drop(q); world.slabFx(laneX(l), z, false); }
        if (q.state === 2 && q.y > -30) { q.vy -= world.slab.fall * dt; q.y += q.vy * dt; q.rx += q.wx * dt; q.rz += q.wz * dt; q.dirty = true; }
        if (!q.dirty && q.state !== 1) continue; // dalele care stau pe loc nu se recalculează
        const j = q.state === 1 ? .05 : 0; q.dirty = false; moved = true;
        dummy.position.set(laneX(l) + R(j), q.y + R(j), z); dummy.rotation.set(q.rx, 0, q.rz); dummy.updateMatrix(); slabs.setMatrixAt(slot * 3 + l, dummy.matrix);
      }
    }
    if (moved) slabs.instanceMatrix.needsUpdate = true;
  }

  // --- ce urmează pe traseu ---
  const CORE = { gap: { jump: true }, split: { lanes: 2 } };
  const typeOf = t => CORE[t] || types[t];
  function spawnEvent() {
    const p = level.hard(s.nextEvent / LENGTH), bag = world.bag(p);
    let type = pick(bag); if (type === s.last && ++s.repeat > 1) type = pick(bag.filter(b => b !== type)); if (type !== s.last) s.repeat = 0;
    const def = typeOf(type), before = typeOf(s.last), speed = speedAt(s.nextEvent), rush = s.burst > 0;
    // Obstacolele vin în valuri: câteva strânse, apoi o clipă de respiro.
    let pause = lerp(1.05, .72, clamp(p, 0, 1)) * level.space;
    if (rush) { pause *= .72; if (--s.burst === 0) s.rest = true; } else if (s.rest) { pause *= 1.35; s.rest = false; } else if (Math.random() < level.burst) s.burst = 2 + (Math.random() * 2 | 0);
    pause = Math.max(.5, pause); s.last = type;
    // Înainte de o săritură lăsăm loc de aterizare, iar obstacolele care vin spre copil pornesc de mai departe,
    // exact cu timpul pe care îl câștigă rostogolindu-se.
    const early = def.early ? def.early * (1 - speed / (speed + def.vel * level.speed)) : 0, extra = early + (def.jump && before ? Math.max(0, AIR * 1.15 - s.pause) : 0);
    const idx = Math.floor((s.nextEvent + extra * speed) / ROW), d = (idx + .5) * ROW; if (d > LENGTH - 56) { s.nextEvent = LENGTH; return; }
    const lanes = [0, 1, 2].sort(() => Math.random() - .5), count = typeof def.lanes === 'function' ? def.lanes(p) : def.lanes || 0;
    const e = { type, d, lanes: lanes.slice(0, count), meshes: [], state: 0, t: 0, vel: 0 };
    if (type === 'gap') { const wide = clamp(Math.floor(AIR * speed * .62 / ROW), 1, p > .7 ? 3 : p > .4 ? 2 : 1); for (let k = 0; k < wide; k++) gaps.set(idx + k, 7); e.long = (wide - 1) * ROW; }
    else if (type === 'split') { for (let k = 0; k < 3; k++) gaps.set(idx + k, (1 << lanes[0]) | (1 << lanes[1])); e.long = 2 * ROW; }
    else def.spawn(e, -d, p);
    events.push(e); s.pause = pause; s.nextEvent = d + speed * (pause - early * .6) + (e.long || 0) + Math.random() * 2;
  }
  // Rupe un obiect mare în bucăți care cad separat.
  function crumble(m) {
    const throwPart = world.crumble(m); m.updateMatrixWorld(true);
    for (const part of m.userData.cluster.parts) { const q = new THREE.Mesh(part.geo, m.material); q.applyMatrix4(part.matrix); q.applyMatrix4(m.matrixWorld); scene.add(q); falling.push({ m: q, size: q.scale.clone(), ...throwPart(q) }); }
    scene.remove(m);
  }
  function hurt() {
    s.lives--; s.streak = 0; s.pain = 1; s.safe = 1.7; s.slow = .3; s.speed *= .55; fx.shake = 1; audio.hit(); hud(); navigator.vibrate?.(80);
    if (s.lives <= 0) { s.mode = 'dead'; s.t = 0; s.vy = 6; for (const r of rows) if (Math.abs(r.idx * ROW - s.d) < 16) r.s.forEach(q => drop(q, Math.random() * 3)); fx.blast(s.x, 0, -s.d, 1.6, 1); audio.boom(.9); }
  }
  // Un obstacol evitat în ultima clipă e răsplătit cu scântei și o notă care urcă la fiecare reușită.
  function dodged() {
    if (s.clock - s.moved > .75) return;
    s.streak++; audio.dodge(s.streak); fx.sparks(s.x, .9 + s.y, -s.d - .4, Math.min(22, 7 + s.streak * 2), .55);
  }
  function updateEvents(dt) {
    while (s.nextEvent < s.d + 118 && s.nextEvent < LENGTH - 58) spawnEvent();
    while (s.nextDecor < s.d + 125 && s.nextDecor < LENGTH + 60) { const e = world.decorate(s.nextDecor); e.d = s.nextDecor; decor.push(e); s.nextDecor += e.gap; }
    for (const e of events) {
      const def = types[e.type]; if (!def) continue;
      e.d -= e.vel * dt; const ahead = e.d - s.d; def.update?.(e, dt, ahead, ahead / (Math.max(8, s.speed) + e.vel));
      if (s.mode === 'run' && s.safe <= 0 && def.hit(e, ahead)) { e.passed = true; hurt(); }
    }
    for (const e of events) if (!e.passed && e.d + (e.long || 0) < s.d - 1.2) { e.passed = true; if (s.mode === 'run' && s.safe <= 0) dodged(); }
    for (const list of [events, decor]) for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.at && s.mode !== 'dead' && e.d - s.d < e.at && e.meshes[0]) { crumble(e.meshes[0]); e.meshes = []; }
      if (e.d < s.d - 14 && s.mode !== 'finish') { e.meshes.forEach(m => scene.remove(m)); list.splice(i, 1); }
    }
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i], p = f.m.position; f.life -= dt; if (!f.fire) f.vy -= world.debris * dt;
      p.x += f.vx * dt; p.y += f.vy * dt; p.z += f.vz * dt; f.m.rotation.x += f.wx * dt; f.m.rotation.z += f.wz * dt;
      if (f.fire) for (f.puff = (f.puff || 0) + dt * 40; f.puff > 1; f.puff--) fx.trail(p.x, p.y, p.z, f.m.scale.x); // la fel de dese pe orice ecran
      else {
        const g = world.ground(p.x, p.z) + .3; if (f.life < .4) f.m.scale.copy(f.size).multiplyScalar(Math.max(.01, f.life / .4));
        if (p.y < g && f.vy < 0) { if (f.vy < -4) fx.dust(p.x, g, p.z, 3, 1.1); p.y = g; f.vy *= -.25; f.vx *= .5; f.vz *= .5; f.wx *= .4; f.wz *= .4; }
      }
      if (f.life <= 0) { f.land?.(); if (!f.keep) scene.remove(f.m); falling.splice(i, 1); }
    }
  }

  function jump() { s.vy = world.jump; s.air = true; s.want = 0; audio.jump(); fx.dust(s.x, 0, -s.d, 4, .6); }
  function input(a) {
    if (s.mode !== 'run') return; s.moved = s.clock;
    if (a === 'left') s.lane = Math.max(0, s.lane - 1); else if (a === 'right') s.lane = Math.min(2, s.lane + 1);
    else if (a === 'jump') { if (s.air) s.want = .18; else jump(); }
  }

  function step(real) {
    const dt = real * (s.slow > 0 ? .35 : 1) * (s.mode === 'finish' ? .8 : 1); s.slow -= real; time.value += dt; s.clock += dt; s.t += dt;
    const p = progress(), storm = smooth(p, .2, .85), before = s.d;
    if (s.mode === 'run') {
      s.speed = damp(s.speed, speedAt(s.d) * smooth(s.clock, -.6, 1), 2.2, dt); s.safe -= dt; s.want -= dt;
      if (s.d > LENGTH - 46) { s.lane = 1; if (!s.told) { s.told = true; onCaption('Ușa! Fugi spre lumină!'); } }
      if (s.d > LENGTH - 21) { s.mode = 'finish'; s.t = 0; camPos.set(3.6, 1.3, -LENGTH + 1.5); camLook.set(0, 1.4, -LENGTH + 20); audio.boom(.8); }
    } else if (s.mode === 'finish') {
      s.speed = damp(s.speed, 13, 2, dt); s.lane = 1;
      if (Math.random() < dt * 9) { fx.blast(R(9), 0, -s.d + 7 + Math.random() * 26, 1.5 + Math.random(), .6); audio.boom(.4); }
      if (s.d > LENGTH + .8 && !s.over) { s.over = true; child.root.visible = false; audio.boom(.9); onEnd({ won: true, lives: s.lives, time: s.clock }); }
    } else { s.speed = damp(s.speed, 0, 2.5, dt); if (s.t > 1.9 && !s.over) { s.over = true; onEnd({ won: false, progress: p }); } }
    if (!(s.mode === 'finish' && s.over)) s.d += s.speed * dt;

    s.x = damp(s.x, laneX(s.lane), 13, dt);
    if (s.air || s.mode === 'dead') {
      s.vy -= world.gravity * (s.mode === 'dead' ? .45 : 1) * dt; s.y += s.vy * dt;
      if (s.y <= 0 && s.mode !== 'dead') { s.y = 0; s.air = false; fx.dust(s.x, 0, -s.d, 5, .7); audio.step(); if (s.want > 0) jump(); }
    }
    if (s.mode === 'run' && !s.air) { const q = slabAt(s.d, s.x); if (q && q.state === 2 && q.gap && s.safe <= 0) { hurt(); if (s.mode === 'run') { s.vy = world.jump; s.air = true; fx.sparks(s.x, 0, -s.d, 24, 1); } } }

    updateEvents(dt); layout(dt); fx.update(dt);

    const off = s.x - laneX(s.lane); child.root.position.set(s.x, s.y, -s.d); child.root.rotation.z = off * .16; child.root.rotation.y = off * .3;
    if (s.mode !== 'finish') child.root.visible = !(s.safe > 0 && s.mode === 'run' && Math.sin(time.value * 34) > .35);
    if (child.update(dt, time.value, s.speed, s.air || s.mode === 'dead' ? 'air' : 'run') && !s.air) { audio.step(); fx.dust(s.x, 0, -s.d + .3, 1, .45); }

    // --- camera: merge exact cu copilul, iar netezirea se aplică doar distanței dintre ei ---
    const tall = aspect < .8, z = -s.d;
    if (s.mode === 'finish') { wantPos.set(3, 1.5, -LENGTH + 1); wantLook.set(0, 1.5, Math.max(-LENGTH + 9, z + 3)); }
    else {
      camPos.z -= s.d - before; camLook.z -= s.d - before;
      if (s.mode === 'dead') { wantPos.set(s.x * .5, 5.5, z + 6); wantLook.set(s.x, -1, z - 2); }
      else { wantPos.set(s.x * .62, 4.3 + s.y * .18, z + (tall ? 7.6 : 7)); wantLook.set(s.x * .75, .8 + s.y * .15, z - 4.5); }
    }
    // Intrarea: camera pornește din fața copilului și se rotește în spatele lui.
    const intro = s.mode === 'run' && !calm ? 1 - smooth(s.clock, .5, 2.7) : 0;
    if (intro > 0) { const a = intro * 2.5, r = lerp(tall ? 7.6 : 7, 4.2, intro); wantPos.set(s.x + Math.sin(a) * r, lerp(4.3, .75, intro), z + Math.cos(a) * r); wantLook.set(s.x, lerp(.8, 1.35, intro), z - 4.5 * (1 - intro)); camPos.copy(wantPos); camLook.copy(wantLook); }
    for (const [v, w] of [[camPos, wantPos], [camLook, wantLook]]) { v.x = damp(v.x, w.x, 7, dt); v.y = damp(v.y, w.y, 5, dt); v.z = damp(v.z, w.z, 3, dt); }
    camera.position.copy(camPos); camera.lookAt(camLook);
    if (!calm) { // zguduitură din unde line, nu salturi la întâmplare
      const k = fx.shake ** 2 * .34 + storm * .012, t = time.value;
      camera.position.x += k * (Math.sin(t * 47) + Math.sin(t * 31 + 2)) * .6; camera.position.y += k * (Math.sin(t * 53 + 1) + Math.sin(t * 37)) * .6; camera.rotation.z += k * .08 * Math.sin(t * 41);
    }
    camera.fov = (tall ? 74 : 58) + (calm ? 0 : s.speed * .35); camera.updateProjectionMatrix();

    sun.target.position.set(0, 0, z - 6); sun.position.set(9, 24, z - 26); rim.target.position.set(0, 1, z); rim.position.set(-6, 7, z + 12);
    world.update(dt, z, p, storm, s.mode !== 'finish'); scene.fog.far = lerp(world.fog.far, world.fog.storm, storm); audio.run(s.mode === 'dead' ? 0 : p, world.sound); hud(); s.pain = Math.max(0, s.pain - real * 1.8);
    const wide = s.mode === 'finish' || (s.mode === 'run' && s.clock < 2.5 && !calm); if (wide !== s.wide) { s.wide = wide; onCinematic(wide); }
  }
  const cinema = createCinema(renderer, scene, camera, world.sunDir, light, world.rays);

  return {
    planet, scene, camera, reset, step, input, state: s, air: AIR, typeOf, get upcoming() { return { events, gaps }; },
    warm() {
      const extra = world.samples(); extra.forEach((m, i) => { m.position.set(i - 1, 1, -8); scene.add(m); }); camera.position.set(0, 4, 7); camera.lookAt(0, 1, -5); cinema.warm(); extra.forEach(m => scene.remove(m));
    },
    // Pe dispozitive lente se renunță la efectele de film.
    render(film) { if (film) cinema.render({ time: time.value, hit: s.pain, storm: smooth(progress(), .2, .85) }); else renderer.render(scene, camera); },
    resize(w, h, pixels) { cinema.resize(w, h); aspect = w / h; camera.aspect = aspect; camera.updateProjectionMatrix(); fx.setScale(pixels, aspect < .8 ? 78 : 63); },
    dispose() {
      scene.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } if (o.isInstancedMesh) o.dispose(); });
      sun.shadow.map?.dispose(); cinema.dispose();
    },
  };
}
