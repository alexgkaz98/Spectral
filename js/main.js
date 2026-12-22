import * as THREE from 'three';
import { createWorld, HALF, END } from './world.js';
import { createChild } from './child.js';
import { createAudio } from './audio.js';
import { drawPlanet } from './planets.js';

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
const SPEED = 2.1, FIRST_Z = 1.5, LAST_Z = END + 4;

// Fontul trebuie să fie gata înainte de a scrie numele pe uși, dar nu așteptăm la nesfârșit.
await Promise.race([document.fonts.load('400 48px Jost').catch(() => {}), new Promise(r => setTimeout(r, 2500))]);

const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#020202'); scene.fog = new THREE.Fog('#020202', 7, 62);
const camera = new THREE.PerspectiveCamera(58, 1, .05, 80);
const world = createWorld(scene), child = createChild(), audio = createAudio();
scene.add(child.root);

// Stări: title -> walk <-> focus -> enter -> planet -> focus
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
  game.state = s;
  $('choice').hidden = s !== 'focus'; $('pad').hidden = !touch || s !== 'walk'; $('mute').hidden = s === 'title';
  $('planet').hidden = s !== 'planet';
  audio.intensity(s === 'planet' || s === 'enter' ? 2 : s === 'focus' ? 1 : 0);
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
function returnToCorridor() {
  if (game.state !== 'planet') return;
  document.activeElement?.blur(); game.x = 0; setState('focus');
}

function press(dir) {
  if (game.state === 'focus') leaveDoor();
  if (game.state === 'walk') { game.auto = false; held[dir] = true; }
}
const KEYS = { ArrowUp: 'forward', KeyW: 'forward', ArrowDown: 'back', KeyS: 'back' };
addEventListener('keydown', e => {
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
$('return').addEventListener('click', returnToCorridor);
$('mute').addEventListener('click', () => {
  const m = $('mute').getAttribute('aria-pressed') !== 'true';
  $('mute').setAttribute('aria-pressed', m); $('mute').textContent = m ? 'Sunet oprit' : 'Sunet pornit';
  $('mute').blur(); audio.mute(m);
});
document.addEventListener('visibilitychange', () => { release(); audio.pause(document.hidden); });

let time = 0;
function step(dt) {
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
    if (game.timer > 2.1) showPlanet();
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

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6)); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < .8 ? 70 : 58; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

let last = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  step(dt); if (game.state !== 'planet') renderer.render(scene, camera);
});
$('start').disabled = false; $('start').textContent = 'Începe';

window.spectral = { game, step, renderer, render: () => renderer.render(scene, camera) }; // pentru teste
