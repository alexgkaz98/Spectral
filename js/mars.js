import * as THREE from 'three';
import { cluster, createFx, createWind, rockGeometry } from './fx.js';
import { NOISE, OUT, R, color, lerp, noise3, noiseMap, pick, smooth } from './noise.js';

// Marte: canion roșu, lavă, stâlpi de piatră și meteoriți.
const theme = { fog: '#e0563c', skyMid: '#a8327e', skyTop: '#1c1060', sun: '#8fdcff', ground: '#e2672f', road: '#ffcb8c', rock: '#8a2f62', cliff: '#e04a2a', strata: ['#ffa53a', '#b3245e', '#ff7038', '#6d2a8c', '#ffc05a'],
  lava: '#ff5a14', dust: '#d8744a', spark: '#ff9a3c' };
const CHUNK = 60, CHUNKS = 4;

function groundTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#dedede'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1500; i++) {
    const s = Math.random() ** 3 * 9 + 1; g.fillStyle = Math.random() < .55 ? `rgba(90,30,40,${Math.random() * .1})` : `rgba(255,245,230,${Math.random() * .16})`;
    g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, s * 1.5, s, Math.random() * 3, 0, 7); g.fill();
  }
  for (let i = 0; i < 9; i++) { // crăpături
    let x = Math.random() * 512, y = Math.random() * 512, a = Math.random() * 7; g.strokeStyle = 'rgba(110,35,40,.3)'; g.lineWidth = 1 + Math.random() * 1.5; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 14; k++) { a += R(.35); x += Math.cos(a) * 22; y += Math.sin(a) * 22; g.lineTo(x, y); } g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

export function createMars(kit) {
  const { scene, light, calm, audio, s, time, laneX, laneHit, breakable, fall, LANE, ROW } = kit;
  const fogColor = color(theme.fog), sunDir = new THREE.Vector3(.2, .13, -1).normalize();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 40, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { horizon: { value: fogColor }, mid: { value: color(theme.skyMid) }, top: { value: color(theme.skyTop) }, sunColor: { value: color(theme.sun) }, sunDir: { value: sunDir }, noiseMap, time, storm: { value: 0 }, bolt: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 horizon, mid, top, sunColor, sunDir; uniform float time, storm, bolt; varying vec3 vDir; ${NOISE}
      // Phobos și Deimos: luni mici, luminate dintr-o parte.
      vec3 moon(vec3 c, vec3 d, vec3 m, float rad) {
        float t = dot(d, m); vec3 p = (d - m * t) / rad; float q = dot(p, p); if (t < 0.0 || q >= 1.0) return c;
        float lit = smoothstep(-0.2, 0.9, dot(p - m * sqrt(1.0 - q), vec3(0.6, 0.6, 0.53)));
        return mix(c, mix(c * 0.7, vec3(1.0, 0.72, 0.6) * (0.55 + 0.7 * fbm(p.xy * 5.0)), lit), smoothstep(1.0, 0.94, q));
      }
      void main() { vec3 d = normalize(vDir); float h = max(0.0, d.y);
        vec3 c = mix(horizon, mid, smoothstep(0.02, 0.2, h)); c = mix(c, top, smoothstep(0.14, 0.5, h));
        vec2 q = d.xz / (h + 0.22) * 1.3; float cloud = fbm(q + vec2(time * 0.05, time * 0.13) + fbm(q * 1.7 - time * 0.04));
        c = mix(c, vec3(1.0, 0.4, 0.34), smoothstep(0.42, 0.8, cloud) * (0.35 + storm * 0.5) * smoothstep(0.0, 0.12, h));
        c *= 1.0 - smoothstep(0.5, 0.2, cloud) * storm * 0.5 * smoothstep(0.02, 0.3, h);
        c += vec3(1.0, 0.75, 0.6) * bolt * smoothstep(0.4, 0.75, cloud) * 0.8;
        float s = max(0.0, dot(d, sunDir)); float veil = 1.0 - storm * 0.55;
        c += sunColor * (pow(s, 26.0) * 0.26 + pow(s, 180.0) * 0.6 + smoothstep(0.9988, 0.9993, s) * 6.0) * veil;
        vec2 st = d.xz / (d.y + 0.4) * 90.0; c += step(0.9965, h2(floor(st))) * smoothstep(0.35, 0.8, h) * (1.0 - storm * 0.6) * 0.8;
        c = moon(c, d, normalize(vec3(-0.3, 0.17, -1.0)), 0.06); c = moon(c, d, normalize(vec3(-0.06, 0.21, -1.0)), 0.02);
        gl_FragColor = vec4(c, 1.0); ${OUT} }`,
  }));
  sky.renderOrder = 1; sky.frustumCulled = false; scene.add(sky);

  // --- lava de sub drum ---
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(9, 210), new THREE.ShaderMaterial({
    uniforms: { hot: { value: color(theme.lava) }, horizon: { value: fogColor }, time, noiseMap },
    vertexShader: 'varying vec3 vW; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 p = viewMatrix * w; vD = -p.z; gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform vec3 hot, horizon; uniform float time; varying vec3 vW; varying float vD; ${NOISE}
      void main() { vec2 p = vW.xz * 0.9; float n = fbm(p + vec2(time * 0.3, time * 0.5) + fbm(p * 1.8 - time * 0.25) * 1.6);
        vec3 c = mix(hot * 0.1, hot * 2.2, smoothstep(0.35, 0.62, n)); c += vec3(1.0, 0.75, 0.3) * smoothstep(0.62, 0.8, n) * 2.5;
        gl_FragColor = vec4(mix(c, horizon, smoothstep(22.0, 135.0, vD)), 1.0); ${OUT} }`,
  }));
  lava.rotation.x = -Math.PI / 2; lava.position.y = -1.15; lava.renderOrder = .7; scene.add(lava);

  // --- dalele drumului ---
  const map = groundTexture();
  const slabGeo = new THREE.BoxGeometry(LANE - .05, 1, ROW - .06, 3, 1, 4), sp = slabGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {   // margini sfărâmate
    const x = sp.getX(i), z = sp.getZ(i), y = sp.getY(i), edge = Math.abs(x) > .9 || Math.abs(z) > 1.4;
    if (edge) sp.setXYZ(i, x * (.95 + noise3(x * 3, 1, z * 3) * .06), y - (y > 0 ? noise3(x * 2, 5, z * 2) * .07 : 0), z * (.965 + noise3(z * 3, 2, x * 3) * .04));
  }
  slabGeo.computeVertexNormals(); slabGeo.translate(0, -.5, 0);
  const slabMat = new THREE.MeshLambertMaterial({ map });

  // --- terenul din lateral ---
  const landMat = new THREE.MeshLambertMaterial({ vertexColors: true, map, flatShading: true });
  const COLS = [2.95, 3.15, 4, 5.5, 7.5, 10, 13, 16, 19, 22, 26, 31, 37, 44, 53, 64, 80, 105], ZN = 24;
  const heightAt = (x, z) => {
    const a = Math.abs(x); if (a < 3) return -1.6;
    const dunes = noise3(x * .22, 3, z * .22) * 1.3 * smooth(a, 3.5, 9) + noise3(x * .9, 8, z * .9) * .22;
    const mesa = smooth(noise3(x * .035 + 40, 1, z * .03), .42, .56) * smooth(a, 11, 24), top = 9 + noise3(x * .05, 6, z * .05) * 16;
    return dunes + mesa * top + smooth(a, 40, 100) * 10;
  };
  const cliff = color(theme.cliff), sand = color(theme.ground), strata = theme.strata.map(color), tmpC = new THREE.Color(), tmpC2 = new THREE.Color();
  const chunks = [], W = COLS.length;
  for (let c = 0; c < CHUNKS; c++) for (const side of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(1, 1, W - 1, ZN);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    const m = new THREE.Mesh(geo, landMat); m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = .5; scene.add(m);
    chunks.push({ m, side, slot: c, idx: null, h: new Float32Array(W * (ZN + 3)) });
  }
  // Construiește o bucată de teren câte puțin, pe mai multe cadre, ca să nu se simtă nicio oprire.
  function* shape(ch) {
    const { position: p, uv, color: col, normal: nor } = ch.m.geometry.attributes, { h, side } = ch, z0 = -(ch.idx * CHUNK) - CHUNK, dz = CHUNK / ZN;
    const xs = COLS.map((_, c) => side * (side > 0 ? COLS[c] : COLS[W - 1 - c]));
    for (let r = -1; r <= ZN + 1; r++) { for (let c = 0; c < W; c++) h[(r + 1) * W + c] = heightAt(xs[c], z0 + r * dz); yield; }
    for (let r = 0; r <= ZN; r++) {
      for (let c = 0; c < W; c++) {
        const i = r * W + c, k = i + W, x = xs[c], z = z0 + r * dz, y = h[k], a = Math.max(0, c - 1), b = Math.min(W - 1, c + 1);
        const sx = (h[k - c + b] - h[k - c + a]) / (xs[b] - xs[a]), sz = (h[k + W] - h[k - W]) / (2 * dz), q = Math.hypot(sx, 1, sz);
        nor.setXYZ(i, -sx / q, 1 / q, -sz / q); p.setXYZ(i, x, y, z); uv.setXY(i, x / 5, (z + y) / 5); tmpC.copy(sand);
        if (y > 1.2) {
          const u = (y * .62 + noise3(x * .06, 2, z * .06) * 3.5) % strata.length, n = u | 0;
          tmpC2.copy(strata[n]).lerp(strata[(n + 1) % strata.length], smooth(u - n, .55, 1)).lerp(cliff, .25); tmpC.lerp(tmpC2, smooth(y, 1.2, 3.5)).multiplyScalar(.95 + .35 * noise3(3, y * .9, 1));
        } else tmpC.lerp(strata[1], Math.min(1, noise3(x * .12, 4, z * .12) ** 2 * 1.1));
        col.setXYZ(i, tmpC.r, tmpC.g, tmpC.b);
      }
      yield;
    }
    p.needsUpdate = nor.needsUpdate = uv.needsUpdate = col.needsUpdate = true;
  }
  let jobs = [];
  function terrain(all) {
    const base = Math.floor(s.d / CHUNK) - 1;
    for (const c of chunks) { const idx = base + (((c.slot - base) % CHUNKS) + CHUNKS) % CHUNKS; if (c.idx !== idx) { c.idx = idx; jobs = jobs.filter(j => j.c !== c); jobs.push({ c, run: shape(c) }); } }
    for (let n = all ? Infinity : 3; n > 0 && jobs.length; n--) if (jobs[0].run.next().done) jobs.shift();
  }

  // Lava curge pe munți: vine luminoase care coboară pe pante, plus crăpături aprinse în câmpie.
  landMat.onBeforeCompile = sh => {
    sh.uniforms.lavaTime = time; sh.uniforms.noiseMap = noiseMap; sh.uniforms.lavaHot = { value: color(theme.lava) };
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
        // Fiecare versant folosește o singură direcție; la muchia dintre direcții lava se stinge.
        float turn = abs(sl.z) / (abs(sl.x) + abs(sl.z) + 0.001);
        vec3 v = veins(turn < 0.5 ? vLand.z : vLand.x + 40.0, vLand.y);
        v.xy *= high * steep * smoothstep(0.0, 0.07, abs(turn - 0.5));
        float river = v.x, halo = v.y, flow = v.z;
        float crack = abs(fbm(vLand.xz * 0.22) - 0.5);
        float plain = (1.0 - high) * smoothstep(0.013, 0.003, crack) * smoothstep(0.45, 0.62, n2(vLand.xz * 0.07 + 5.0)) * smoothstep(3.4, 5.0, abs(vLand.x));
        diffuseColor.rgb *= 1.0 - max(river, plain) * 0.9;
        totalEmissiveRadiance += lavaHot * (river * (0.7 + 3.2 * smoothstep(0.32, 0.68, flow)) + halo * halo * 0.2 + plain * (1.2 + 0.7 * sin(lavaTime * 1.7 + vLand.z * 0.3)))
          + vec3(1.0, 0.7, 0.25) * river * smoothstep(0.55, 0.78, flow) * 2.2;`);
  };

  // --- vulcanul de la orizont ---
  const volcano = new THREE.Group(), lavaU = { time, noiseMap, hot: { value: color(theme.lava) }, horizon: { value: fogColor }, top: { value: color(theme.skyTop) } };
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
  plume.position.set(12, 112, 2); volcano.add(plume); volcano.traverse(o => { o.frustumCulled = false; o.renderOrder = .8; }); volcano.scale.setScalar(.42); scene.add(volcano);

  const wind = createWind(scene, { tint: theme.dust, count: light ? 240 : 420 });

  // --- roci, turnuri, meteoriți ---
  const rockMat = new THREE.MeshLambertMaterial({ color: theme.rock, flatShading: true });
  const hotMat = new THREE.MeshLambertMaterial({ color: '#3a1408', emissive: theme.lava, emissiveIntensity: .34, flatShading: true });
  const ringGeo = new THREE.RingGeometry(.55, .8, 32), ringMat = new THREE.MeshBasicMaterial({ color: color(theme.spark).multiplyScalar(2.5), transparent: true, opacity: 0, depthWrite: false });
  const rockGeos = [1, 2, 3, 4].map(n => rockGeometry(n * 11)), partGeos = [5, 6, 7].map(n => rockGeometry(n * 11, 1)), fx = createFx(scene, { ...theme, rock: rockMat, light });
  const rock = (mat, x, y, z, size, tall = size) => {
    const m = new THREE.Mesh(pick(rockGeos), mat); m.position.set(x, y, z); m.scale.set(size, tall, size); m.rotation.y = Math.random() * 6; m.castShadow = m.receiveShadow = true; scene.add(m); return m;
  };
  // Stâlpi de piatră cu înălțimea și raza 1, scalați la plasare.
  const pillars = [0, 1, 2, 3].map(k => {
    const n = 4 + k % 3, o = new THREE.Object3D();
    return cluster(Array.from({ length: n }, (_, i) => {
      const r = 1.15 - .4 * i / n; o.position.set(R(.15), (i + .5) / n, R(.15)); o.rotation.set(0, Math.random() * 6, 0); o.scale.set(r, .72 / n, r); o.updateMatrix(); return { geo: pick(partGeos), matrix: o.matrix.clone() };
    }));
  });
  const pillar = (x, y, z, h, r) => { const m = breakable(pick(pillars), rockMat); m.position.set(x, y, z); m.scale.set(r, h, r); m.castShadow = true; scene.add(m); return m; };
  const boulders = (e, z) => e.lanes.forEach(l => { const m = rock(rockMat, laneX(l), .62, z, .95, 1.05); m.userData.lane = l; e.meshes.push(m); });
  const smash = (e, m) => { fx.blast(m.position.x, .6, m.position.z, 1.1, .9); scene.remove(m); e.meshes.splice(e.meshes.indexOf(m), 1); };
  const hitRock = (e, ahead) => { const m = laneHit(e, ahead, .95, 1.35); if (m) smash(e, m); return !!m; };

  const types = {
    rock: { lanes: 1, spawn: boulders, hit: hitRock },
    pair: { lanes: 2, spawn: boulders, hit: hitRock },
    tower: {
      jump: true, spawn(e, z) { const side = pick([-1, 1]), m = pillar(side * 5, -.1, z, 10.5, .8); e.side = side; e.meshes.push(m); },
      update(e, dt, ahead, eta) {
        const m = e.meshes[0]; if (!m) return;
        if (e.state === 0 && eta < 2.1) { e.state = 1; fx.dust(e.side * 5, 0, -e.d, 8, 1.2); audio.crack(); }
        if (e.state === 1) {
          e.t = Math.min(1, e.t + dt / .95); m.rotation.z = e.side * e.t ** 2.4 * Math.PI / 2; m.position.y = lerp(-.1, .38, e.t);
          if (e.t === 1) { e.state = 2; for (const x of [-3.5, -1, 1.5, 3.8]) fx.dust(x, .1, -e.d, 5, 1.4); fx.blast(0, .2, -e.d, 1, .6); audio.boom(.6); }
        }
      },
      hit(e, ahead) { if (e.state !== 2 || Math.abs(ahead) > .7 || s.y > .75) return false; fx.shards(s.x, .6, -e.d, 14, 1); return true; },
    },
    meteor: {
      lanes: p => (p > .5 ? 2 : 1),
      spawn(e, z) { e.rings = e.lanes.map(l => { const m = new THREE.Mesh(ringGeo, ringMat.clone()); m.rotation.x = -Math.PI / 2; m.position.set(laneX(l), .06, z); scene.add(m); e.meshes.push(m); return m; }); },
      update(e, dt, ahead, eta) {
        if (!e.landed) { const o = smooth(-eta, -2.6, -2) * (.55 + .4 * Math.sin(time.value * 16)); for (const m of e.rings) { m.material.opacity = o; m.scale.setScalar(1 + .25 * Math.sin(time.value * 8)); } }
        if (e.state || eta > 1.7) return;
        e.state = 1; audio.crack(); const T = .7;
        for (const l of e.lanes) {
          const x = laneX(l), m = rock(hotMat, x + R(12), 34, -e.d - 20, .95);
          fall({ m, life: T, fire: true, keep: true, vx: (x - m.position.x) / T, vy: -33.4 / T, vz: 20 / T, wx: 5, wz: 3, land() {
            if (!e.landed) { e.landed = true; e.rings.forEach(q => { scene.remove(q); q.material.dispose(); }); e.meshes = e.meshes.filter(q => !e.rings.includes(q)); }
            m.userData.lane = l; m.position.set(x, .55, -e.d); e.meshes.push(m); fx.blast(x, .1, -e.d, 1.5, .75); audio.boom(.75);
          } });
        }
      },
      hit: hitRock,
    },
  };
  let jets = [], next = {};

  return {
    fx, sunDir, fog: { color: fogColor, near: 22, far: 140, storm: 100 }, types, ground: heightAt, debris: 15, gate: theme.sun, rays: [.8, .9, 1.1], sound: 'mars',
    gravity: 35, jump: 11.9, slab: { geo: slabGeo, mat: slabMat, paint: (c, shade) => c.set(theme.road).multiplyScalar(shade * .95), fall: 16 },
    lights: { sun: ['#ffd9b0', 3.6], rim: ['#7fc4ff', .9], sky: '#c09cff', ground: '#c23a3a', ambient: 1.6 },
    bag: p => ['rock', 'rock', 'pair', 'gap', ...(p > .12 ? ['tower', 'pair'] : []), ...(p > .25 ? ['meteor', 'meteor', 'split'] : []), ...(p > .6 ? ['meteor', 'meteor', 'tower', 'gap'] : [])],
    reset() { jets = []; next = { sky: 2, geyser: 2, bolt: 0 }; terrain(true); },
    decorate(d) {
      const side = pick([-1, 1]), x = side * (5.6 + Math.random() * 6), m = pillar(x, heightAt(x, -d) - .3, -d, 4 + Math.random() * 6, .7 + Math.random() * .75); m.rotation.z = R(.08);
      return { meshes: [m], at: Math.random() < .75 ? 16 + Math.random() * 16 : -99, gap: 7 + Math.random() * 9 };
    },
    crumble(m) {
      const side = Math.sign(m.position.x), { x, z } = m.position; fx.dust(x, 1.5, z, 9, 1.8); fx.shards(x, 2.5, z, 9, .8); fx.shake = Math.max(fx.shake, .28); audio.boom(.28);
      return () => ({ vx: side * (.5 + Math.random() * 3), vy: Math.random() * 3, vz: 1 + R(3), wx: R(4), wz: R(4), life: 3.2 });
    },
    slabFx(x, z, gap) { if (gap) fx.dust(x, 0, z, 3, 1.1); else if (Math.random() < .3) fx.sparks(x, -.8, z, 4, .7); },
    update(dt, z, p, storm, running) {
      terrain(); sky.position.z = z; lava.position.z = z - 80; volcano.position.set(-62, 16, z - 330); sky.material.uniforms.storm.value = wind.storm.value = storm; wind.flow.value = time.value; wind.eye.value.copy(kit.eye);
      next.sky -= dt;
      if (next.sky <= 0 && running) {
        next.sky = lerp(2.6, .7, p) * (.6 + Math.random() * .8);
        const side = pick([-1, 1]), x = side * (13 + Math.random() * 34), tz = z - 34 - Math.random() * 60, m = rock(hotMat, x + R(10) - side * 14, 46, tz - 24, 1 + Math.random() * 1.3), T = 1.15, to = heightAt(x, tz);
        fall({ m, life: T, fire: true, vx: (x - m.position.x) / T, vy: (to - 46) / T, vz: 24 / T, wx: 3, wz: 2, land() { fx.blast(x, to, tz, 2.4, .35); audio.boom(.4); } });
      }
      if (storm > .4 && Math.random() < dt * .22 && !calm) { next.bolt = 1; audio.boom(.3); } next.bolt *= Math.exp(-5 * dt); sky.material.uniforms.bolt.value = next.bolt;
      // Scântei care plutesc în aer și gheizere de lavă pe marginea drumului.
      if (Math.random() < dt * (light ? 20 : 34)) fx.ember(R(11), Math.random() * 3, z - 4 - Math.random() * 26);
      next.geyser -= dt; if (next.geyser <= 0) { next.geyser = lerp(2.4, 1.1, p) + Math.random(); jets.push({ x: pick([-1, 1]) * (5.5 + Math.random() * 7), z: z - 24 - Math.random() * 16, t: 1.3, puff: 0 }); audio.boom(.18); }
      for (let i = jets.length - 1; i >= 0; i--) { const j = jets[i]; j.t -= dt; for (j.puff += dt * 45; j.puff > 1; j.puff--) fx.jet(j.x, heightAt(j.x, j.z), j.z, Math.min(1, j.t * 2)); if (j.t <= 0) jets.splice(i, 1); }
    },
    // Obiecte care apar abia mai târziu, desenate o dată la încărcare ca să fie pregătite.
    samples: () => [new THREE.Mesh(rockGeos[0], hotMat), new THREE.Mesh(rockGeos[0], rockMat), new THREE.Mesh(ringGeo, ringMat)],
  };
}
