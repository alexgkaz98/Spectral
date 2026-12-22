import * as THREE from 'three';
import { createChild } from './child.js';
import { createCinema } from './cinema.js';
import { createFx, noise3, rockGeometry } from './fx.js';

// Nivelul de alergare. „theme” conține culorile planetei, ca să poată fi refolosit la celelalte.
export const MARS = { fog: '#a8452a', skyTop: '#1b1040', sun: '#9fd0ff', ground: '#c4703f', rock: '#6e3a34', cliff: '#b0482a', strata: ['#d98a45', '#7a2438', '#e0a25a', '#9c3324', '#5c2546'], ambient: '#a98cf0', bounce: '#8a2c12',
  lava: '#ff5a14', dust: '#a85a32', spark: '#ff9a3c', light: '#ffd9b0' };

export const LENGTH = 950;
const LANE = 1.95, ROW = 3, ROWS = 46, CHUNK = 60, CHUNKS = 4;
const GRAVITY = 35, JUMP = 11.9, LIVES = 3;
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const pick = a => a[Math.random() * a.length | 0], R = a => (Math.random() * 2 - 1) * a;

function groundTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#cfcfcf'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5000; i++) {
    const s = Math.random() ** 3 * 9 + 1; g.fillStyle = Math.random() < .55 ? `rgba(40,20,15,${Math.random() * .22})` : `rgba(255,240,225,${Math.random() * .2})`;
    g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, s * 1.5, s, Math.random() * 3, 0, 7); g.fill();
  }
  for (let i = 0; i < 9; i++) { // crăpături
    let x = Math.random() * 512, y = Math.random() * 512, a = Math.random() * 7; g.strokeStyle = 'rgba(20,8,6,.6)'; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 14; k++) { a += R(.7); x += Math.cos(a) * 16; y += Math.sin(a) * 16; g.lineTo(x, y); } g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

const NOISE = `float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return n2(p) * 0.55 + n2(p * 2.1 + 7.0) * 0.3 + n2(p * 4.3 + 3.0) * 0.15; }`;
const OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

export function createRunner({ renderer, light = false, theme = MARS, audio, calm, onHud, onEnd, onCaption, onCinematic }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .1, 520);
  const fogColor = new THREE.Color(theme.fog); scene.fog = new THREE.Fog(theme.fog, 22, 135); scene.background = fogColor;
  const color = c => new THREE.Color(c);

  // --- lumină și cer ---
  const sunDir = new THREE.Vector3(.2, .13, -1).normalize();
  const sun = new THREE.DirectionalLight(theme.light, 3.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.002; sun.shadow.normalBias = .04;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 26, bottom: -16, near: 1, far: 80 });
  const rim = new THREE.DirectionalLight('#ff9a5e', 1.1);
  scene.add(sun, sun.target, rim, rim.target, new THREE.HemisphereLight(theme.ambient, theme.bounce, 1.35));
  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 40, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { horizon: { value: fogColor }, top: { value: color(theme.skyTop) }, sunColor: { value: color(theme.sun) }, sunDir: { value: sunDir }, time: { value: 0 }, storm: { value: 0 }, bolt: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 horizon, top, sunColor, sunDir; uniform float time, storm, bolt; varying vec3 vDir; ${NOISE}
      void main() { vec3 d = normalize(vDir); float h = max(0.0, d.y);
        vec3 c = mix(horizon, top, smoothstep(0.0, 0.62, h));
        vec2 q = d.xz / (h + 0.22) * 1.3; float cloud = fbm(q + vec2(time * 0.05, time * 0.13) + fbm(q * 1.7 - time * 0.04));
        c = mix(c, horizon * vec3(1.9, 1.35, 1.5), smoothstep(0.42, 0.8, cloud) * (0.35 + storm * 0.5) * smoothstep(0.0, 0.12, h));
        c *= 1.0 - smoothstep(0.5, 0.2, cloud) * storm * 0.5 * smoothstep(0.02, 0.3, h);
        c += vec3(1.0, 0.75, 0.6) * bolt * smoothstep(0.4, 0.75, cloud) * 0.8;
        float s = max(0.0, dot(d, sunDir)); float veil = 1.0 - storm * 0.55;
        c += sunColor * (pow(s, 26.0) * 0.26 + pow(s, 180.0) * 0.6 + smoothstep(0.9988, 0.9993, s) * 6.0) * veil;
        vec2 st = d.xz / (d.y + 0.4) * 90.0; c += step(0.9965, h2(floor(st))) * smoothstep(0.35, 0.8, h) * (1.0 - storm) * 0.5;
        gl_FragColor = vec4(c, 1.0); ${OUT} }`,
  }));
  sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);

  // --- lava de sub drum ---
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(9, 210), new THREE.ShaderMaterial({
    uniforms: { hot: { value: color(theme.lava) }, horizon: { value: fogColor }, time: { value: 0 } },
    vertexShader: 'varying vec3 vW; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 p = viewMatrix * w; vD = -p.z; gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform vec3 hot, horizon; uniform float time; varying vec3 vW; varying float vD; ${NOISE}
      void main() { vec2 p = vW.xz * 0.9; float n = fbm(p + vec2(time * 0.3, time * 0.5) + fbm(p * 1.8 - time * 0.25) * 1.6);
        vec3 c = mix(hot * 0.1, hot * 2.2, smoothstep(0.35, 0.62, n)); c += vec3(1.0, 0.75, 0.3) * smoothstep(0.62, 0.8, n) * 2.5;
        gl_FragColor = vec4(mix(c, horizon, smoothstep(22.0, 135.0, vD)), 1.0); ${OUT} }`,
  }));
  lava.rotation.x = -Math.PI / 2; lava.position.y = -1.15; scene.add(lava);

  // --- dalele drumului ---
  const map = groundTexture();
  const slabGeo = new THREE.BoxGeometry(LANE - .05, 1, ROW - .06, 3, 1, 4), sp = slabGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {   // margini sfărâmate
    const x = sp.getX(i), z = sp.getZ(i), y = sp.getY(i), edge = Math.abs(x) > .9 || Math.abs(z) > 1.4;
    if (edge) sp.setXYZ(i, x * (.95 + noise3(x * 3, 1, z * 3) * .06), y - (y > 0 ? noise3(x * 2, 5, z * 2) * .07 : 0), z * (.965 + noise3(z * 3, 2, x * 3) * .04));
  }
  slabGeo.computeVertexNormals(); slabGeo.translate(0, -.5, 0);
  const slabMat = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 3, roughness: .95 });
  const slabs = new THREE.InstancedMesh(slabGeo, slabMat, ROWS * 3); slabs.receiveShadow = true; slabs.frustumCulled = false; scene.add(slabs);
  const rows = Array.from({ length: ROWS }, () => ({ idx: -1, s: [0, 1, 2].map(() => ({})) }));

  // --- terenul din lateral ---
  const landMat = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 1, flatShading: true });
  const COLS = [2.95, 3.15, 4, 5.5, 7.5, 10, 13, 16, 19, 22, 26, 31, 37, 44, 53, 64, 80, 105], ZN = 24;
  const heightAt = (x, z) => {
    const a = Math.abs(x); if (a < 3) return -1.6;
    const dunes = noise3(x * .22, 3, z * .22) * 1.3 * smooth(a, 3.5, 9) + noise3(x * .9, 8, z * .9) * .22;
    const mesa = smooth(noise3(x * .035 + 40, 1, z * .03), .42, .56) * smooth(a, 11, 24), top = 9 + noise3(x * .05, 6, z * .05) * 16;
    return dunes + mesa * top + smooth(a, 40, 100) * 10;
  };
  const cliff = color(theme.cliff), sand = color(theme.ground), strata = theme.strata.map(color), pale = color('#d8b49a'), tmpC = new THREE.Color(), tmpC2 = new THREE.Color();
  const chunks = [];
  for (let c = 0; c < CHUNKS; c++) for (const side of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(1, 1, COLS.length - 1, ZN);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    const m = new THREE.Mesh(geo, landMat); m.receiveShadow = true; m.frustumCulled = false; scene.add(m); chunks.push({ m, side, slot: c, idx: null });
  }
  function shapeChunk(ch, idx) {
    ch.idx = idx; const { position: p, uv, color: col, normal: nor } = ch.m.geometry.attributes, W = COLS.length;
    for (let r = 0; r <= ZN; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c, x = ch.side * (ch.side > 0 ? COLS[c] : COLS[W - 1 - c]), z = -(idx * CHUNK) - CHUNK + (r / ZN) * CHUNK, y = heightAt(x, z);
      const sx = heightAt(x + .8, z) - heightAt(x - .8, z), sz = heightAt(x, z + .8) - heightAt(x, z - .8), q = Math.hypot(sx, 1.6, sz); nor.setXYZ(i, -sx / q, 1.6 / q, -sz / q);
      p.setXYZ(i, x, y, z); uv.setXY(i, x / 5, (z + y) / 5);
      const band = .75 + .35 * noise3(3, y * .9, 1); tmpC.copy(sand);
      if (y > 1.2) { const u = (y * .62 + noise3(x * .06, 2, z * .06) * 3.5) % strata.length, k = u | 0; tmpC2.copy(strata[k]).lerp(strata[(k + 1) % strata.length], smooth(u - k, .55, 1)).lerp(cliff, .25); tmpC.lerp(tmpC2, smooth(y, 1.2, 3.5)).multiplyScalar(band); }
      else tmpC.lerp(strata[1], noise3(x * .12, 4, z * .12) ** 2 * 1.1); col.setXYZ(i, tmpC.r, tmpC.g, tmpC.b);
    }
    p.needsUpdate = nor.needsUpdate = uv.needsUpdate = col.needsUpdate = true;
  }

  // Lava curge pe munți: vine luminoase care coboară pe pante, plus crăpături aprinse în câmpie.
  const landTime = { value: 0 };
  landMat.onBeforeCompile = sh => {
    sh.uniforms.lavaTime = landTime; sh.uniforms.lavaHot = { value: color(theme.lava) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLand; varying vec3 vSlope;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLand = position; vSlope = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLand; varying vec3 vSlope; uniform float lavaTime; uniform vec3 lavaHot; ${NOISE}
      // Vine care coboară pe pantă; „s” e coordonata de-a lungul muntelui. Întoarce: râu, halou, curgere.
      vec3 veins(float s, float y) {
        float w = s + fbm(vec2(s * 0.07, y * 0.11)) * 7.0 + n2(vec2(s * 0.45, y * 0.5)) * 0.7, id = floor(w / 13.0);
        float d = abs(fract(w / 13.0) - 0.5) * 13.0, wide = mix(0.6, 0.22, smoothstep(3.0, 18.0, y)) * (0.45 + h2(vec2(id, 2.0)));
        float on = step(0.22, h2(vec2(id, 7.0)));
        return vec3(on * smoothstep(wide, wide * 0.35, d), on * smoothstep(wide * 5.0, 0.0, d), fbm(vec2(w * 1.1, y * 0.55 + lavaTime * 1.5)));
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 sl = normalize(vSlope); float high = smoothstep(1.2, 5.0, vLand.y), steep = smoothstep(0.93, 0.72, sl.y);
        float turn = smoothstep(0.42, 0.58, abs(sl.z) / (abs(sl.x) + abs(sl.z) + 0.001));
        vec3 v = mix(veins(vLand.z, vLand.y), veins(vLand.x + 40.0, vLand.y), turn);
        v.xy *= high * steep * (1.0 - 0.75 * smoothstep(0.35, 0.0, abs(turn - 0.5)));
        float river = v.x, halo = v.y, flow = v.z;
        float crack = abs(fbm(vLand.xz * 0.22) - 0.5);
        float plain = (1.0 - high) * smoothstep(0.013, 0.003, crack) * smoothstep(0.45, 0.62, n2(vLand.xz * 0.07 + 5.0)) * smoothstep(3.4, 5.0, abs(vLand.x));
        diffuseColor.rgb *= 1.0 - max(river, plain) * 0.9;
        totalEmissiveRadiance += lavaHot * (river * (0.7 + 3.2 * smoothstep(0.32, 0.68, flow)) + halo * halo * 0.2 + plain * (1.2 + 0.7 * sin(lavaTime * 1.7 + vLand.z * 0.3)))
          + vec3(1.0, 0.7, 0.25) * river * smoothstep(0.55, 0.78, flow) * 2.2;`);
  };

  // --- vulcanul de la orizont ---
  const volcano = new THREE.Group(), lavaU = { time: landTime, hot: { value: color(theme.lava) }, horizon: { value: fogColor }, top: { value: color(theme.skyTop) } };
  const coneGeo = new THREE.CylinderGeometry(13, 120, 105, 72, 22, true), cp = coneGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), t = (y + 52.5) / 105, a = Math.atan2(z, x), k = (1 - .32 * Math.sin(t * Math.PI)) * (.9 + .2 * noise3(Math.cos(a) * 3 + 9, t * 3, Math.sin(a) * 3));
    cp.setXYZ(i, x * k, y + (t > .99 ? noise3(Math.cos(a) * 3, 1, Math.sin(a) * 3) * 8 - 4 : 0), z * k);
  }
  volcano.add(new THREE.Mesh(coneGeo, new THREE.ShaderMaterial({ uniforms: lavaU, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vP; varying vec2 vU; void main() { vP = position; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float time; uniform vec3 hot, horizon, top; varying vec3 vP; varying vec2 vU; ${NOISE}
      void main() { float h = vU.y; float a = vU.x * 24.0 + fbm(vec2(vU.x * 60.0, h * 7.0)) * 2.4;
        float id = floor(a), v = abs(fract(a) - 0.5); float reach = 1.0 - h2(vec2(id, 4.0)) * 0.85, w = 0.05 + 0.13 * h2(vec2(id, 9.0));
        float river = smoothstep(w, w * 0.3, v) * smoothstep(reach - 0.25, reach + 0.05, h + 0.25) + smoothstep(0.965, 1.0, h);
        vec3 rock = mix(horizon * 0.95, mix(horizon, top, 0.75) * 0.55, smoothstep(0.05, 0.75, h)) * (0.8 + 0.4 * fbm(vec2(vU.x * 90.0, h * 9.0)));
        float flow = fbm(vec2(a * 2.0, h * 26.0 + time * 0.9));
        gl_FragColor = vec4(rock + hot * river * (0.8 + 2.6 * flow) + hot * smoothstep(0.7, 1.0, h) * 0.18, 1.0); ${OUT} }` })));
  const plume = new THREE.Mesh(new THREE.PlaneGeometry(150, 130), new THREE.ShaderMaterial({ uniforms: lavaU, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float time; uniform vec3 hot, horizon, top; varying vec2 vU; ${NOISE}
      void main() { float h = vU.y, lean = h * h * 0.2, x = vU.x - 0.42 - lean, spread = 0.055 + h * 0.2;
        float n = fbm(vec2(x * 9.0, h * 6.0 - time * 0.35) + fbm(vec2(x * 14.0, h * 9.0 - time * 0.5)));
        float body = smoothstep(spread, spread * 0.2, abs(x) + (n - 0.5) * 0.16) * smoothstep(1.0, 0.55, h);
        vec3 c = mix(top * 0.7, horizon * 1.25, n) + hot * smoothstep(0.42, 0.0, h) * (0.5 + n * 1.6);
        float jet = smoothstep(0.035 + h * 0.05, 0.0, abs(x + (n2(vec2(h * 12.0 - time * 3.0, 1.0)) - 0.5) * 0.06)) * smoothstep(0.34, 0.02, h - 0.12 * n2(vec2(time * 1.3, 2.0)));
        gl_FragColor = vec4(c + (hot * 3.5 + vec3(1.2, 0.8, 0.2)) * jet, clamp(body * 0.85 + jet, 0.0, 1.0) * smoothstep(0.0, 0.03, h)); ${OUT} }` }));
  plume.position.set(12, 112, 2); volcano.add(plume); volcano.traverse(o => { o.frustumCulled = false; }); volcano.scale.setScalar(.42); scene.add(volcano);

  // --- praful purtat de vânt ---
  const windGeo = new THREE.BufferGeometry(), wn = 420, wp = new Float32Array(wn * 6);
  for (let i = 0; i < wn; i++) { const v = [Math.random(), Math.random(), Math.random()]; wp.set([...v, ...v], i * 6); }
  windGeo.setAttribute('position', new THREE.BufferAttribute(wp, 3));
  windGeo.setAttribute('end', new THREE.BufferAttribute(new Float32Array(wn * 2).map((_, i) => i % 2), 1));
  const wind = new THREE.LineSegments(windGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    uniforms: { eye: { value: new THREE.Vector3() }, flow: { value: 0 }, storm: { value: 0 }, tint: { value: color(theme.dust).multiplyScalar(1.7) } },
    vertexShader: `attribute float end; uniform vec3 eye; uniform float flow, storm; varying float vA;
      void main() { vec3 box = vec3(26.0, 9.0, 44.0); vec3 w = position * box; w.x -= flow * (4.0 + position.y * 5.0); w.z += flow * 6.0;
        vec3 o = eye - vec3(13.0, 3.5, 40.0); w = mod(w - o, box) + o; w += vec3(-0.35, 0.05, 0.9) * end * (0.4 + storm);
        vec4 p = viewMatrix * vec4(w, 1.0); vA = (0.12 + storm * 0.5) * (1.0 - end) * smoothstep(0.5, 4.0, -p.z); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 tint; varying float vA; void main() { gl_FragColor = vec4(tint, vA); ${OUT} }` }));
  wind.frustumCulled = false; scene.add(wind);

  // --- roci, turnuri, meteoriți ---
  const rockMat = new THREE.MeshStandardMaterial({ color: theme.rock, roughness: 1, flatShading: true });
  const hotMat = new THREE.MeshStandardMaterial({ color: '#3a1408', emissive: theme.lava, emissiveIntensity: .42, roughness: 1, flatShading: true });
  const ringGeo = new THREE.RingGeometry(.55, .8, 32), ringMat = new THREE.MeshBasicMaterial({ color: color(theme.spark).multiplyScalar(2.5), transparent: true, opacity: 0, depthWrite: false });
  const rockGeos = [1, 2, 3, 4].map(s => rockGeometry(s * 11)), fx = createFx(scene, { ...theme, rock: rockMat });
  const mesh = (mat, x, y, z, sx, sy = sx, sz = sx) => {
    const m = new THREE.Mesh(pick(rockGeos), mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = Math.random() * 6; m.castShadow = m.receiveShadow = true; return m;
  };
  // Un stâlp de piatră făcut din bucăți, cu baza în origine.
  const pillar = (h, r) => {
    const g = new THREE.Group(), n = Math.max(3, Math.round(h / 1.7));
    for (let i = 0; i < n; i++) g.add(mesh(rockMat, R(.12), (i + .5) * h / n, R(.12), r * (1.15 - .4 * i / n), h / n * .72, r * (1.15 - .4 * i / n)));
    return g;
  };

  // --- ușa de la final ---
  const gate = new THREE.Group(); {
    const glow = new THREE.MeshBasicMaterial({ color: color(theme.sun).multiplyScalar(3), fog: false });
    for (const [w, h, x, y] of [[.16, 4.6, -1.5, 2.3], [.16, 4.6, 1.5, 2.3], [3.16, .16, 0, 4.6]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, .3), glow); b.position.set(x, y, 0); gate.add(b); }
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(3, 4.6), new THREE.MeshBasicMaterial({ color: color(theme.sun).multiplyScalar(1.4), transparent: true, opacity: .55, side: THREE.DoubleSide, fog: false }));
    veil.position.y = 2.3; gate.add(veil); const l = new THREE.PointLight(theme.sun, 30, 22, 1.5); l.position.set(0, 2.5, 1.5); gate.add(l);
  }
  gate.position.z = -LENGTH; scene.add(gate);

  const child = createChild({ explorer: true }); child.root.scale.setScalar(1.3); scene.add(child.root);
  child.root.traverse(o => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });

  // --- starea jocului ---
  const s = {}; let events = [], decor = [], falling = [], jets = [], gaps = new Map(), time = 0, aspect = 1;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3(), dummy = new THREE.Object3D();
  const progress = () => clamp(s.d / LENGTH, 0, 1), speedAt = d => 11 + 7.5 * clamp(d / LENGTH, 0, 1);
  const hud = () => onHud?.({ lives: s.lives, progress: progress() });

  function reset() {
    for (const e of [...events, ...decor]) for (const m of e.meshes) scene.remove(m);
    falling.forEach(f => scene.remove(f.m)); events = []; decor = []; falling = []; jets = []; gaps = new Map(); fx.clear();
    Object.assign(s, { mode: 'run', d: 0, x: 0, lane: 1, y: 0, vy: 0, air: false, want: 0, lives: LIVES, safe: 0, slow: 0, speed: 0, clock: 0, t: 0,
      nextEvent: 51, nextDecor: 14, sky: 2, last: '', repeat: 0, bolt: 0, told: false, pain: 0, geyser: 2, wide: null });
    rows.forEach(r => { r.idx = -1; }); child.root.visible = true; child.root.rotation.set(0, 0, 0);
    camPos.set(3.4, .7, -7.5); camLook.set(0, 1.3, 0); layout(); audio.run(0); hud();
  }

  function setRow(row, idx) {
    row.idx = idx; const mask = gaps.get(idx) || 0;
    row.s.forEach((q, l) => Object.assign(q, { state: 0, y: R(.03), vy: 0, rx: 0, rz: 0, wx: 0, wz: 0, t: 0, gap: !!(mask >> l & 1), delay: .35 + Math.random() * 1.1,
      shade: .78 + Math.random() * .35 }));
    row.s.forEach((q, l) => slabs.setColorAt((idx % ROWS) * 3 + l, tmpC.set(theme.ground).lerp(pale, .4).multiplyScalar(q.shade * 1.3)));
    if (slabs.instanceColor) slabs.instanceColor.needsUpdate = true;
  }
  function drop(q, kick = 0) { if (q.state < 2) Object.assign(q, { state: 2, vy: kick, wx: R(1.6), wz: R(1.6) }); }
  const slabAt = (d, x) => { const idx = Math.floor(d / ROW), row = rows[((idx % ROWS) + ROWS) % ROWS]; return row.idx === idx ? row.s[clamp(Math.round(x / LANE) + 1, 0, 2)] : null; };

  // --- ce urmează pe traseu ---
  function spawnEvent() {
    const p = s.nextEvent / LENGTH, idx = Math.floor(s.nextEvent / ROW), d = (idx + .5) * ROW, z = -d;
    const bag = ['rock', 'rock', 'pair', 'gap', ...(p > .12 ? ['tower', 'pair'] : []), ...(p > .25 ? ['meteor', 'meteor', 'split'] : []), ...(p > .6 ? ['meteor', 'meteor', 'tower', 'gap'] : [])];
    let type = pick(bag); if (type === s.last && ++s.repeat > 1) type = pick(bag.filter(b => b !== type)); if (type !== s.last) s.repeat = 0; s.last = type;
    const lanes = [0, 1, 2].sort(() => Math.random() - .5), e = { type, d, lanes: [], meshes: [], state: 0, t: 0 }, laneX = l => (l - 1) * LANE;
    const boulder = l => { const m = mesh(rockMat, laneX(l), .62, z, .95, 1.05, .95); m.userData.lane = l; scene.add(m); e.meshes.push(m); };
    if (type === 'rock' || type === 'pair') { e.lanes = lanes.slice(0, type === 'pair' ? 2 : 1); e.lanes.forEach(boulder); }
    else if (type === 'gap') { gaps.set(idx, 7); if (p > .45) gaps.set(idx + 1, 7); }
    else if (type === 'split') { const mask = (1 << lanes[0]) | (1 << lanes[1]); for (let k = 0; k < 3; k++) gaps.set(idx + k, mask); e.lanes = lanes.slice(0, 2); }
    else if (type === 'tower') {
      const side = pick([-1, 1]), g = pillar(10.5, .62); g.position.set(side * 5, -.1, z); g.userData.side = side; scene.add(g); e.meshes.push(g);
    } else if (type === 'meteor') {
      e.lanes = lanes.slice(0, p > .5 ? 2 : 1);
      e.lanes.forEach(l => { const ring = new THREE.Mesh(ringGeo, ringMat.clone());
        ring.rotation.x = -Math.PI / 2; ring.position.set(laneX(l), .06, z); ring.userData = { lane: l, ring: true }; scene.add(ring); e.meshes.push(ring); });
    }
    events.push(e); s.nextEvent = d + speedAt(d) * lerp(1.4, 1.0, p) + (type === 'split' ? ROW * 2 : 0) + Math.random() * 3;
  }
  function spawnDecor() {
    const side = pick([-1, 1]), x = side * (5.6 + Math.random() * 6), h = 4 + Math.random() * 6, g = pillar(h, .55 + Math.random() * .6);
    g.position.set(x, heightAt(x, -s.nextDecor) - .3, -s.nextDecor); g.rotation.z = R(.08); scene.add(g);
    decor.push({ d: s.nextDecor, meshes: [g], at: Math.random() < .75 ? 16 + Math.random() * 16 : -99 }); s.nextDecor += 7 + Math.random() * 9;
  }
  // Rupe un stâlp în bucăți care cad fiecare separat.
  function crumble(g) {
    const side = Math.sign(g.position.x); g.updateMatrixWorld(true);
    for (const m of [...g.children]) { scene.attach(m); falling.push({ m, vx: side * (.5 + Math.random() * 3), vy: Math.random() * 3, vz: 1 + R(3), wx: R(4), wz: R(4), life: 3.2 }); }
    scene.remove(g); fx.dust(g.position.x, 1.5, g.position.z, 9, 1.8); fx.shards(g.position.x, 2.5, g.position.z, 9, .8); fx.shake = Math.max(fx.shake, .28); audio.boom(.28);
  }
  function skyMeteor() {
    const side = pick([-1, 1]), x = side * (13 + Math.random() * 34), z = -s.d - 34 - Math.random() * 60, m = mesh(hotMat, x + R(10) - side * 14, 46, z - 24, 1 + Math.random() * 1.3);
    scene.add(m); const T = 1.15, to = heightAt(x, z);
    falling.push({ m, life: T, fire: true, vx: (x - m.position.x) / T, vy: (to - 46) / T, vz: 24 / T, wx: 3, wz: 2, land() { fx.blast(x, to, z, 2.4, .35); audio.boom(.4); } });
  }

  function hurt() {
    s.lives--; s.pain = 1; s.safe = 1.7; s.slow = .3; s.speed *= .55; fx.shake = 1; audio.hit(); hud(); navigator.vibrate?.(80);
    if (s.lives <= 0) { s.mode = 'dead'; s.t = 0; s.vy = 6; for (const r of rows) if (Math.abs(r.idx * ROW - s.d) < 16) r.s.forEach(q => drop(q, Math.random() * 3)); fx.blast(s.x, 0, -s.d, 1.6, 1); audio.boom(.9); }
  }
  function breakRock(e, m) { fx.blast(m.position.x, .6, m.position.z, 1.1, .9); scene.remove(m); e.meshes.splice(e.meshes.indexOf(m), 1); }

  function updateEvents(dt) {
    while (s.nextEvent < s.d + 118 && s.nextEvent < LENGTH - 58) spawnEvent();
    while (s.nextDecor < s.d + 125 && s.nextDecor < LENGTH + 60) spawnDecor();
    const sp = Math.max(8, s.speed), free = s.mode === 'run' && s.safe <= 0;
    for (const e of events) {
      const ahead = e.d - s.d, eta = ahead / sp;
      if (e.type === 'tower') {
        const g = e.meshes[0], side = g.userData.side;
        if (e.state === 0 && eta < 2.1) { e.state = 1; fx.dust(side * 5, 0, -e.d, 8, 1.2); audio.crack(); }
        if (e.state === 1) {
          e.t = Math.min(1, e.t + dt / .95); g.rotation.z = side * e.t ** 2.4 * Math.PI / 2; g.position.y = lerp(-.1, .38, e.t);
          if (e.t === 1) { e.state = 2; for (const x of [-3.5, -1, 1.5, 3.8]) fx.dust(x, .1, -e.d, 5, 1.4); fx.blast(0, .2, -e.d, 1, .6); audio.boom(.6); }
        }
        if (free && e.state === 2 && Math.abs(ahead) < .7 && s.y < .75) { hurt(); fx.shards(s.x, .6, -e.d, 14, 1); }
      } else if (e.type === 'meteor') {
        if (e.state === 0) { const o = smooth(-eta, -2.6, -2) * (.55 + .4 * Math.sin(time * 16)); for (const m of e.meshes) { m.material.opacity = o; m.scale.setScalar(1 + .25 * Math.sin(time * 8)); } }
        if (e.state === 0 && eta < 1.7) {
          e.state = 1; const T = .7; audio.crack();
          for (const l of e.lanes) { const x = (l - 1) * LANE, m = mesh(hotMat, x + R(12), 34, -e.d - 20, .95); m.userData.lane = l; scene.add(m);
            falling.push({ m, life: T, fire: true, keep: true, vx: (x - m.position.x) / T, vy: -33.4 / T, vz: 20 / T, wx: 5, wz: 3, land() {
              e.meshes.filter(q => q.userData.ring && q.userData.lane === l).forEach(q => { scene.remove(q); e.meshes.splice(e.meshes.indexOf(q), 1); });
              m.position.set(x, .55, -e.d); e.meshes.push(m); fx.blast(x, .1, -e.d, 1.5, .75); audio.boom(.75); } }); }
        }
      }
      if (free && Math.abs(ahead) < .95 && s.y < 1.35) for (const m of e.meshes) if (m.isMesh && !m.userData.ring && Math.abs((m.userData.lane - 1) * LANE - s.x) < 1.05) { breakRock(e, m); hurt(); break; }
    }
    for (const list of [events, decor]) for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.at && s.mode !== 'dead' && e.d - s.d < e.at && e.meshes[0]) { crumble(e.meshes[0]); e.meshes = []; }
      if (e.d < s.d - 14 && s.mode !== 'finish') { e.meshes.forEach(m => scene.remove(m)); list.splice(i, 1); }
    }
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i], p = f.m.position; f.life -= dt; if (!f.fire) f.vy -= 15 * dt;
      p.x += f.vx * dt; p.y += f.vy * dt; p.z += f.vz * dt; f.m.rotation.x += f.wx * dt; f.m.rotation.z += f.wz * dt;
      if (f.fire) fx.trail(p.x, p.y, p.z, f.m.scale.x);
      else { const g = heightAt(p.x, p.z) + .3; if (p.y < g && f.vy < 0) { if (f.vy < -4) fx.dust(p.x, g, p.z, 3, 1.1); p.y = g; f.vy *= -.25; f.vx *= .5; f.vz *= .5; f.wx *= .4; f.wz *= .4; } }
      if (f.life <= 0) { f.land?.(); if (!f.keep) scene.remove(f.m); falling.splice(i, 1); }
    }
  }

  function layout(dt = 0) {
    const first = Math.max(0, Math.floor(s.d / ROW) - 5);
    for (let k = 0; k < ROWS; k++) {
      const idx = first + k, slot = idx % ROWS, row = rows[slot]; if (row.idx !== idx) setRow(row, idx);
      const ahead = idx * ROW - s.d;
      row.s.forEach((q, l) => {
        const at = s.speed * (1.15 + q.delay * .55);
        if (q.gap && q.state === 0 && ahead < at + 9) q.state = 1;
        if (q.gap && q.state === 1 && ahead < at) { drop(q, 1.5); fx.dust((l - 1) * LANE, 0, -idx * ROW - 1.5, 3, 1.1); if (l === 1) { audio.boom(.35); fx.shake = Math.max(fx.shake, .3); } }
        if (ahead < -ROW - .15 - q.delay * .4 && q.state < 2 && idx * ROW < LENGTH - 3) { drop(q); if (Math.random() < .3) fx.sparks((l - 1) * LANE, -.8, -idx * ROW - 1.5, 4, .7); }
        if (q.state === 2) { q.vy -= 16 * dt; q.y += q.vy * dt; q.rx += q.wx * dt; q.rz += q.wz * dt; }
        const j = q.state === 1 ? .05 : 0;
        dummy.position.set((l - 1) * LANE + R(j), Math.max(-9, q.y) + R(j), -idx * ROW - ROW / 2); dummy.rotation.set(q.rx, 0, q.rz); dummy.scale.setScalar(1); dummy.updateMatrix();
        slabs.setMatrixAt(slot * 3 + l, dummy.matrix);
      });
    }
    slabs.instanceMatrix.needsUpdate = true;
    const base = Math.floor(s.d / CHUNK) - 1;
    for (const c of chunks) { const idx = base + (((c.slot - base) % CHUNKS) + CHUNKS) % CHUNKS; if (c.idx !== idx) shapeChunk(c, idx); }
  }

  function jump() { s.vy = JUMP; s.air = true; s.want = 0; audio.jump(); fx.dust(s.x, 0, -s.d, 4, .6); }
  function input(a) {
    if (s.mode !== 'run') return;
    if (a === 'left') s.lane = Math.max(0, s.lane - 1); else if (a === 'right') s.lane = Math.min(2, s.lane + 1);
    else if (a === 'jump') { if (s.air) s.want = .18; else jump(); }
  }

  function step(real) {
    let dt = real * (s.slow > 0 ? .35 : 1) * (s.mode === 'finish' ? .8 : 1); s.slow -= real; time += dt; s.clock += dt; s.t += dt;
    const p = progress(), storm = smooth(p, .2, .85);
    if (s.mode === 'run') {
      s.speed = damp(s.speed, speedAt(s.d) * smooth(s.clock, -.6, 1), 2.2, dt); s.safe -= dt; s.want -= dt;
      if (s.d > LENGTH - 46) { s.lane = 1; if (!s.told) { s.told = true; onCaption?.('Ușa! Fugi spre lumină!'); } }
      if (s.d > LENGTH - 21) { s.mode = 'finish'; s.t = 0; camPos.set(3.6, 1.3, -LENGTH + 1.5); camLook.set(0, 1.4, -LENGTH + 20); audio.boom(.8); }
    } else if (s.mode === 'finish') {
      s.speed = damp(s.speed, 13, 2, dt); s.lane = 1;
      if (Math.random() < dt * 9) { const z = -s.d + 7 + Math.random() * 26; fx.blast(R(9), 0, z, 1.5 + Math.random(), .6); audio.boom(.4); }
      if (s.d > LENGTH + .8 && !s.over) { s.over = true; child.root.visible = false; audio.boom(.9); onEnd({ won: true, lives: s.lives, time: s.clock }); }
    } else if (s.mode === 'dead') { s.speed = damp(s.speed, 0, 2.5, dt); if (s.t > 1.9 && !s.over) { s.over = true; onEnd({ won: false, progress: p }); } }
    if (s.mode === 'run') s.over = false;
    if (!(s.mode === 'finish' && s.over)) s.d += s.speed * dt;

    s.x = damp(s.x, (s.lane - 1) * LANE, 13, dt);
    if (s.air || s.mode === 'dead') {
      s.vy -= GRAVITY * (s.mode === 'dead' ? .45 : 1) * dt; s.y += s.vy * dt;
      if (s.y <= 0 && s.mode !== 'dead') { s.y = 0; s.air = false; fx.dust(s.x, 0, -s.d, 5, .7); audio.step(); if (s.want > 0) jump(); }
    }
    if (s.mode === 'run' && !s.air) { const q = slabAt(s.d, s.x); if (q && q.state === 2 && q.gap && s.safe <= 0) { hurt(); if (s.mode === 'run') { s.vy = JUMP; s.air = true; fx.sparks(s.x, 0, -s.d, 24, 1); } } }

    updateEvents(dt); layout(dt);
    s.sky -= dt; if (s.sky <= 0 && s.mode !== 'finish') { skyMeteor(); s.sky = lerp(2.6, .7, p) * (.6 + Math.random() * .8); }
    if (storm > .4 && Math.random() < dt * .22 && !calm) { s.bolt = 1; audio.boom(.3); } s.bolt *= Math.exp(-5 * dt);
    fx.update(dt);

    child.root.position.set(s.x, s.y, -s.d); child.root.rotation.z = (s.x - (s.lane - 1) * LANE) * .16; child.root.rotation.y = ((s.x - (s.lane - 1) * LANE)) * .3;
    if (s.mode !== 'finish') child.root.visible = !(s.safe > 0 && s.mode === 'run' && Math.sin(time * 34) > .35);
    if (child.update(dt, time, s.speed, s.air || s.mode === 'dead' ? 'air' : 'run') && !s.air) { audio.step(); fx.dust(s.x, 0, -s.d + .3, 1, .45); }

    // camera
    const tall = aspect < .8;
    if (s.mode === 'finish') { wantPos.set(3.0, 1.5, -LENGTH + 1); wantLook.set(0, 1.5, Math.max(-LENGTH + 9, -s.d + 3)); }
    else if (s.mode === 'dead') { wantPos.set(s.x * .5, 5.5, -s.d + 6); wantLook.set(s.x, -1, -s.d - 2); }
    else { wantPos.set(s.x * .62, 4.3 + s.y * .18, -s.d + (tall ? 7.6 : 7)); wantLook.set(s.x * .75, .8 + s.y * .15, -s.d - 4.5); }
    // Intrarea: camera pornește din fața copilului și se rotește în spatele lui.
    const intro = s.mode === 'run' && !calm ? 1 - smooth(s.clock, .5, 2.7) : 0;
    if (intro > 0) { const a = intro * 2.5, r = lerp(7, 4.2, intro); wantPos.set(s.x + Math.sin(a) * r, lerp(4.3, .75, intro), -s.d + Math.cos(a) * r); wantLook.set(s.x, lerp(.8, 1.35, intro), -s.d - 4.5 * (1 - intro)); camPos.copy(wantPos); camLook.copy(wantLook); }
    const kz = s.mode === 'run' ? 11 : 3; camPos.x = damp(camPos.x, wantPos.x, 7, dt); camPos.y = damp(camPos.y, wantPos.y, 5, dt); camPos.z = damp(camPos.z, wantPos.z, kz, dt);
    camLook.x = damp(camLook.x, wantLook.x, 7, dt); camLook.y = damp(camLook.y, wantLook.y, 5, dt); camLook.z = damp(camLook.z, wantLook.z, kz, dt);
    camera.position.copy(camPos); camera.lookAt(camLook);
    if (!calm) { const k = (fx.shake ** 2) * .38 + storm * .012; camera.position.x += R(k); camera.position.y += R(k); camera.rotation.z += R(k * .1); }
    camera.fov = (tall ? 74 : 58) + (calm ? 0 : s.speed * .35); camera.updateProjectionMatrix();

    const z = -s.d; sky.position.set(0, 0, z); lava.position.z = z - 80;
    sun.target.position.set(0, 0, z - 6); sun.position.set(9, 24, z - 26); rim.target.position.set(0, 1, z); rim.position.set(-6, 7, z + 12);
    sky.material.uniforms.time.value = lava.material.uniforms.time.value = time; sky.material.uniforms.storm.value = wind.material.uniforms.storm.value = storm; sky.material.uniforms.bolt.value = s.bolt;
    wind.material.uniforms.eye.value.copy(camPos); wind.material.uniforms.flow.value = time; scene.fog.far = lerp(140, 100, storm); audio.run(s.mode === 'dead' ? 0 : p); hud();
    landTime.value = time; volcano.position.set(-62, 16, z - 330); s.pain = Math.max(0, s.pain - real * 1.8);
    // Scântei care plutesc în aer și gheizere de lavă pe marginea drumului.
    if (Math.random() < dt * 34) fx.ember(R(11), Math.random() * 3, z - 4 - Math.random() * 26);
    s.geyser -= dt; if (s.geyser <= 0) { s.geyser = lerp(2.4, 1.1, p) + Math.random(); jets.push({ x: pick([-1, 1]) * (5.5 + Math.random() * 7), z: z - 24 - Math.random() * 16, t: 1.3 }); audio.boom(.18); }
    for (let i = jets.length - 1; i >= 0; i--) { const j = jets[i]; j.t -= dt; fx.jet(j.x, heightAt(j.x, j.z), j.z, Math.min(1, j.t * 2)); if (j.t <= 0) jets.splice(i, 1); }
    const wide = s.mode === 'finish' || (s.mode === 'run' && s.clock < 2.5 && !calm); if (wide !== s.wide) { s.wide = wide; onCinematic?.(wide); }
  }
  const cinema = createCinema(renderer, scene, camera, sunDir, light);

  return { scene, camera, reset, step, input, state: s, get events() { return events; }, gaps,
    get upcoming() { return { events, gaps }; },
    warm() { const extra = [mesh(hotMat, 0, 1, -8, 1), new THREE.Mesh(ringGeo, ringMat)]; extra.forEach(m => scene.add(m)); camera.position.set(0, 4, 7); camera.lookAt(0, 1, -5); cinema.warm(); extra.forEach(m => scene.remove(m)); },
    // Pe dispozitive lente se renunță la efectele de film.
    render(quality) { if (quality > .9) cinema.render({ time, hit: s.pain, storm: smooth(progress(), .2, .85) }); else renderer.render(scene, camera); },
    resize(w, h, pixels) { cinema.resize(w, h); aspect = w / h; camera.aspect = aspect; camera.updateProjectionMatrix(); fx.setScale(pixels, aspect < .8 ? 78 : 63); } };
}
