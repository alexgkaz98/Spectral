import * as THREE from 'three';
import { createWorld, HALF, END } from './world.js';
import { createChild } from './child.js';
import { createAudio } from './audio.js';
import { drawPlanet } from './planets.js';
import { createRunner } from './runner.js';

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
const SPEED = 2.1, FIRST_Z = 1.5, LAST_Z = END + 4;

// Fontul trebuie să fie gata înainte de a scrie numele pe uși, dar nu așteptăm la nesfârșit.
await Promise.race([document.fonts.load('400 48px Jost').catch(() => {}), new Promise(r => setTimeout(r, 2500))]);

const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#020202'); scene.fog = new THREE.Fog('#020202', 7, 62);
const camera = new THREE.PerspectiveCamera(58, 1, .05, 80);
const world = createWorld(scene), child = createChild(), audio = createAudio();
scene.add(child.root);

// Stări: title -> walk <-> focus -> enter -> planet (în construcție) sau run <-> result -> focus
const game = { state: 'title', x: 0, z: FIRST_Z, facing: 0, door: null, passed: null, auto: false, timer: 0 };
const held = { forward: false, back: false };
const camPos = new THREE.Vector3(0, 1.5, FIRST_Z + 2.6), camLook = new THREE.Vector3(0, 1.2, FIRST_Z - 5);
const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

function caption(text, seconds = 4) {
  $('caption').textContent = text; $('caption').classList.add('on');
  clearTimeout(caption.t); caption.t = setTimeout(() => $('caption').classList.remove('on'), seconds * 1000);
}
function setState(s) {
  game.state = s; document.body.classList.toggle('running', ['run', 'result', 'pause'].includes(s)); if (s !== 'run') document.body.classList.remove('film');
  if (s === 'focus') $('enter').textContent = wins.has(game.door.id) ? 'Intră din nou' : 'Intră';
  $('choice').hidden = s !== 'focus'; $('pad').hidden = !touch || s !== 'walk'; $('mute').hidden = s === 'title';
  $('planet').hidden = s !== 'planet'; $('result').hidden = s !== 'result' && s !== 'pause'; $('hud').hidden = s !== 'run';
  audio.intensity(['planet', 'enter', 'run', 'result', 'pause'].includes(s) ? 2 : s === 'focus' ? 1 : 0);
}
function release() { held.forward = held.back = false; }

function start() {
  if (game.state !== 'title') return;
  audio.start(); $('title').classList.add('gone'); document.activeElement?.blur(); setState('walk');
  caption(touch ? 'Ține apăsat pe „Mergi”.' : 'Ține apăsată săgeata sus sau W ca să mergi.', 5);
}
function focusDoor(d) {
  game.door = d; game.auto = false; release(); // copilul se oprește; pentru a pleca trebuie apăsat din nou
  document.documentElement.style.setProperty('--glow', d.color);
  document.documentElement.style.setProperty('--glow-ink', d.ink || '#0a0a0a');
  $('caption').classList.remove('on'); setState('focus');
}
function leaveDoor() {
  if (game.state !== 'focus') return;
  game.passed = game.door; game.door = null; setState('walk');
}
function enterDoor() {
  if (game.state !== 'focus') return;
  game.timer = 0; setState('enter'); audio.whoosh();
}
function showPlanet() {
  const d = game.door, c = $('planetArt').getContext('2d');
  c.clearRect(0, 0, 640, 640); drawPlanet(c, d, 320, 320, d.ring ? 160 : 230);
  $('planetName').textContent = d.name; $('planetText').textContent = d.text; setState('planet'); $('return').focus();
}

// --- nivelul de alergare ---
let runner = null, lives = -1;
const wins = new Set(); try { JSON.parse(localStorage.getItem('spectral-wins') || '[]').forEach(w => wins.add(w)); } catch { /* fără salvare */ }
function prepareRun() {
  runner = createRunner({ renderer, light: touch, audio, calm, onCinematic: on => document.body.classList.toggle('film', on), onCaption: caption, onEnd: endRun, onHud(h) {
    $('track').firstElementChild.style.transform = `scaleX(${h.progress})`;
    if (h.lives !== lives) { lives = h.lives; $('lives').setAttribute('aria-label', `${lives} vieți`); [...$('lives').children].forEach((el, i) => el.classList.toggle('lost', i >= lives)); $('track').setAttribute('aria-valuenow', Math.round(h.progress * 100)); }
  } });
  resize(); runner.reset(); runner.warm(); audio.run(null);
}
function startRun() {
  document.activeElement?.blur(); runner.reset(); setState('run'); $('flash').style.opacity = 1;
  caption(touch ? 'Glisează stânga sau dreapta ca să te ferești. Glisează în sus ca să sari.' : 'Săgețile stânga și dreapta te feresc. Săgeata sus sau spațiu te fac să sari.', 5);
}
function showResult(title, text, main) { $('resultTitle').textContent = title; $('resultText').textContent = text; $('again').textContent = main; $('caption').classList.remove('on'); }
function endRun(r) {
  if (r.won) {
    wins.add(game.door.id); try { localStorage.setItem('spectral-wins', JSON.stringify([...wins])); } catch { /* fără salvare */ }
    $('flash').style.opacity = 1; showResult(`Ai scăpat de pe ${game.door.name}`, `Ai ajuns la ușă în ${Math.round(r.time)} de secunde, cu ${r.lives === 1 ? 'o viață rămasă' : r.lives + ' vieți rămase'}.`, 'Mai aleargă o dată');
  } else showResult(`${game.door.name} te-a prins`, `Ai parcurs ${Math.round(r.progress * 100)}% din drum.`, 'Încearcă din nou');
  audio.run(null); setState('result');
}
function pauseRun() { if (game.state === 'run') { showResult('Pauză', 'Planeta te așteaptă.', 'Continuă'); setState('pause'); audio.run(null); } }
function again() { if (game.state === 'pause') { document.activeElement?.blur(); setState('run'); } else if (game.state === 'result') startRun(); }
const RUN_KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'jump' };
let swipe = null; // o atingere = o singură mișcare, oricât de lung e gestul; pentru următoarea ridici degetul
addEventListener('pointerdown', e => { if (game.state === 'run' && e.target.tagName !== 'BUTTON') swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, used: false }; });
addEventListener('pointermove', e => {
  if (!swipe || swipe.used || e.pointerId !== swipe.id || game.state !== 'run') return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
  if (Math.abs(dx) > Math.abs(dy)) runner.input(dx > 0 ? 'right' : 'left'); else if (dy < 0) runner.input('jump');
  swipe.used = true;
});
addEventListener('pointerup', e => { if (swipe && e.pointerId === swipe.id) { if (!swipe.used && game.state === 'run') runner.input('jump'); swipe = null; } });
addEventListener('pointercancel', () => { swipe = null; });
$('again').addEventListener('click', again);

function returnToCorridor() {
  if (!['planet', 'result', 'pause'].includes(game.state)) return;
  audio.run(null);
  document.activeElement?.blur(); game.x = 0; setState('focus');
}

function press(dir) {
  if (game.state === 'focus') leaveDoor();
  if (game.state === 'walk') { game.auto = false; held[dir] = true; }
}
const KEYS = { ArrowUp: 'forward', KeyW: 'forward', ArrowDown: 'back', KeyS: 'back' };
addEventListener('keydown', e => {
  if (game.state === 'run') {
    const a = RUN_KEYS[e.code]; if (a) { e.preventDefault(); if (!e.repeat) runner.input(a); return; }
    if (e.code === 'Escape' || e.code === 'KeyP') { pauseRun(); return; }
  } else if ((game.state === 'result' || game.state === 'pause') && e.target.tagName !== 'BUTTON' && e.code === 'Enter' && !e.repeat) { again(); return; }
  const dir = KEYS[e.code];
  if (dir) { e.preventDefault(); if (!e.repeat) press(dir); }
  else if (e.code === 'KeyM' && !e.repeat) $('mute').click();
  else if ((e.code === 'Enter' || e.code === 'KeyE') && !e.repeat && e.target.tagName !== 'BUTTON') {
    if (game.state === 'title') { if (!$('start').disabled) start(); } else enterDoor();
  }
});
addEventListener('keyup', e => { if (KEYS[e.code]) held[KEYS[e.code]] = false; });
addEventListener('blur', release);
for (const [id, dir] of [['walk', 'forward'], ['back', 'back']]) {
  $(id).addEventListener('pointerdown', e => { e.preventDefault(); $(id).setPointerCapture(e.pointerId); press(dir); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) $(id).addEventListener(ev, () => { held[dir] = false; });
}
addEventListener('contextmenu', e => e.preventDefault());
$('start').addEventListener('click', start);
$('enter').addEventListener('click', enterDoor);
$('skip').addEventListener('click', () => { $('skip').blur(); leaveDoor(); game.auto = true; });
$('return').addEventListener('click', returnToCorridor); $('leave').addEventListener('click', returnToCorridor);
$('mute').addEventListener('click', () => {
  const m = $('mute').getAttribute('aria-pressed') !== 'true';
  $('mute').setAttribute('aria-pressed', m); $('mute').textContent = m ? 'Sunet oprit' : 'Sunet pornit';
  $('mute').blur(); audio.mute(m);
});
document.addEventListener('visibilitychange', () => { release(); if (document.hidden) pauseRun(); audio.pause(document.hidden); });

let time = 0;
function step(dt) {
  if (['run', 'result', 'pause'].includes(game.state)) {
    if (game.state !== 'pause') runner.step(dt);
    $('flash').style.opacity = Math.max(0, $('flash').style.opacity - dt * 1.4); return;
  }
  time += dt;
  const oldX = game.x, oldZ = game.z, d = game.door;
  let face = game.facing;

  if (game.state === 'walk') {
    const dir = (held.forward || game.auto ? 1 : 0) - (held.back ? 1 : 0);
    game.z = THREE.MathUtils.clamp(game.z - dir * SPEED * dt, LAST_Z, FIRST_Z);
    if (dir) face = dir > 0 ? 0 : Math.PI;
    game.x = damp(game.x, 0, 3, dt);
    if (game.passed && Math.abs(game.z - game.passed.z) > 1.5) { game.passed = null; game.auto = false; }
    const near = world.doors.find(q => q !== game.passed && Math.abs(game.z - q.z) < .8);
    if (near) focusDoor(near);
    if (game.z < END + 6.6 && world.vanish()) { audio.powerCut(); caption('Era cineva acolo?'); }
    if (dir > 0 && game.z === LAST_Z) { game.auto = false; caption('Coridorul se termină aici. Întoarce-te la uși.'); }
  } else if (game.state === 'focus') {
    game.x = damp(game.x, d.side * .35, 3, dt); game.z = damp(game.z, d.z, 3, dt);
    face = -d.side * Math.PI / 2;
  } else if (game.state === 'enter') {
    game.timer += dt; face = -d.side * Math.PI / 2; game.z = damp(game.z, d.z, 6, dt);
    if (game.timer > .7) game.x += d.side * SPEED * .8 * dt;
    $('flash').style.opacity = THREE.MathUtils.smoothstep(game.timer, 1.2, 2);
    if (game.timer > 2.1) { if (d.playable) startRun(); else showPlanet(); }
  }
  if (game.state !== 'enter') $('flash').style.opacity = Math.max(0, $('flash').style.opacity - dt * 1.4);

  const turn = Math.atan2(Math.sin(face - game.facing), Math.cos(face - game.facing));
  game.facing += turn * (1 - Math.exp(-7 * dt));
  const speed = Math.min(SPEED, Math.hypot(game.x - oldX, game.z - oldZ) / Math.max(dt, .001));
  child.root.position.set(game.x, 0, game.z); child.root.rotation.y = game.facing;
  world.aimTorch(game.x, game.z, game.facing);
  if (child.update(dt, time, speed < .12 ? 0 : speed)) audio.step();

  // Camera: în spatele copilului pe coridor, cu fața la ușă când e în dreptul ei.
  if (d) {
    const push = game.state === 'enter' ? Math.min(1.5, game.timer * .75) : 0;
    wantPos.set(-d.side * (HALF - .2) + d.side * push, 1.5, d.z + .25 * (1 - push / 1.5));
    wantLook.set(d.side * HALF, 1.3, d.z);
  } else {
    const sway = calm ? 0 : 1;
    wantPos.set(Math.sin(time * .5) * .05 * sway, 1.55 + Math.sin(time * .8) * .02 * sway, game.z + 2.7);
    wantLook.set(0, 1.12, game.z - 4);
  }
  const k = d ? 3.2 : 2.8;
  for (const a of ['x', 'y', 'z']) { camPos[a] = damp(camPos[a], wantPos[a], k, dt); camLook[a] = damp(camLook[a], wantLook[a], k, dt); }
  camera.position.copy(camPos); camera.lookAt(camLook);

  world.doors.forEach(q => q.update(dt, time, q === d, q === d && game.state === 'enter'));
  world.update(dt, time, calm);
}

let quality = touch ? 1.4 : 1.6;
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality)); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < .8 ? 70 : 58; camera.updateProjectionMatrix();
  runner?.resize(innerWidth, innerHeight, innerHeight * renderer.getPixelRatio());
}
addEventListener('resize', resize); resize();
// Pregătim nivelul din timp, cât se vede „Se încarcă…”, ca să nu sacadeze la intrare.
prepareRun();

const inRun = () => ['run', 'result', 'pause'].includes(game.state);
const draw = () => (inRun() ? runner.render(quality) : renderer.render(scene, camera));
let last = performance.now(), slow = 0;
renderer.setAnimationLoop(now => {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  // Pe telefoane mai lente scădem rezoluția ca jocul să rămână fluid.
  slow = Math.max(0, slow + (dt > .024 ? 1 : -1)); if (slow > 80 && quality > .8) { quality *= .8; slow = 0; resize(); }
  step(dt); if (game.state !== 'planet') draw();
});
$('start').disabled = false; $('start').textContent = 'Începe';

window.spectral = { game, step, renderer, render: draw, focusDoor, doors: world.doors, get runner() { return runner; } }; // pentru teste
