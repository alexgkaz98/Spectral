import * as THREE from 'three';
import { cluster, createFx, createWind, rockGeometry } from './fx.js';
import { NOISE, OUT, R, color, lerp, noiseMap, pick, smooth } from './noise.js';

// Saturn: drum de gheață care plutește printre inele, deasupra unei mări de nori aurii. Gravitație mică, sărituri lungi.
const theme = { horizon: '#d4783f', mid: '#6a3a80', top: '#0a0f36', sun: '#fff0c8', dust: '#8fb0e6', spark: '#8fe4ff', hazard: '#ff3fb4', wave: '#ffd23f' };
const CLOUDS = -15;

function iceTextures() {
  const make = () => { const c = document.createElement('canvas'); c.width = c.height = 512; return [c, c.getContext('2d')]; };
  const [a, g] = make(), [b, e] = make(); g.fillStyle = '#dff1ff'; g.fillRect(0, 0, 512, 512); e.fillStyle = '#000'; e.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 20 + Math.random() * 90, s = g.createRadialGradient(x, y, 0, x, y, r);
    s.addColorStop(0, pick(['rgba(90,160,225,.3)', 'rgba(255,255,255,.4)', 'rgba(130,120,220,.2)'])); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  for (let i = 0; i < 26; i++) { // fisuri drepte, ca în gheață, luminate din interior
    let x = Math.random() * 512, y = Math.random() * 512, d = Math.random() * 7; const w = .6 + Math.random() * 2.2;
    for (const c of [g, e]) { c.beginPath(); c.moveTo(x, y); } for (let k = 0; k < 5; k++) { d += R(.6); x += Math.cos(d) * 46; y += Math.sin(d) * 46; g.lineTo(x, y); e.lineTo(x, y); }
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = w; g.stroke(); e.strokeStyle = `rgba(255,255,255,${.25 + Math.random() * .5})`; e.lineWidth = w; e.stroke();
  }
  return [a, b].map(c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(.27, .27); t.anisotropy = 8; return t; });
}
// Margini luminoase, ca la gheața privită din unghi.
const rimmed = (mat, tint, power = 1) => {
  const rim = { value: color(tint).multiplyScalar(power) };
  mat.onBeforeCompile = sh => { sh.uniforms.rimTint = rim; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimTint;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += rimTint * pow(clamp(1.0 - abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.5);'); };
  mat.customProgramCacheKey = () => 'rim'; return mat;
};
// Un mănunchi de cristale cu șase fețe.
function crystals(n, spread, seed) {
  const o = new THREE.Object3D(), list = [];
  for (let i = 0; i < n; i++) {
    const h = i ? .5 + ((seed * 7 + i * 13) % 10) / 14 : 1.35, r = .2 + .1 * (i ? h : 1.4), geo = new THREE.LatheGeometry([[0, 0], [r * .8, 0], [r, h * .7], [0, h]].map(([x, y]) => new THREE.Vector2(x, y)), 6), a = i * 2.4 + seed;
    o.position.set(i ? Math.cos(a) * spread : 0, 0, i ? Math.sin(a) * spread : 0); o.rotation.set(i ? Math.sin(a) * .5 : 0, a, i ? -Math.cos(a) * .5 : 0); o.updateMatrix(); list.push({ geo, matrix: o.matrix.clone() });
  }
  return cluster(list);
}

export function createSaturn(kit) {
  const { scene, light, calm, audio, s, time, laneX, laneHit, breakable, fall, LANE, ROW } = kit;
  const horizon = color(theme.horizon), sunDir = new THREE.Vector3(.3, .17, -1).normalize();

  // --- cerul: stele, inelele uriașe și două luni ---
  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 40, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { noiseMap, time, horizon: { value: horizon }, mid: { value: color(theme.mid) }, top: { value: color(theme.top) }, sunColor: { value: color(theme.sun) }, sunDir: { value: sunDir } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 horizon, mid, top, sunColor, sunDir; uniform float time; varying vec3 vDir; ${NOISE}
      vec3 moon(vec3 c, vec3 d, vec3 m, float rad, vec3 tint) {
        float t = dot(d, m); vec3 p = (d - m * t) / rad; float q = dot(p, p); if (t < 0.0 || q > 1.0) return c;
        vec3 n = p - m * sqrt(1.0 - q); float lit = smoothstep(-0.1, 0.9, dot(n, normalize(vec3(0.75, 0.45, 0.35))));
        return mix(c, mix(c * 0.55, tint * (0.6 + 0.8 * fbm(p.xy * 4.0 + 9.0)), lit), smoothstep(1.0, 0.95, q));
      }
      void main() { vec3 d = normalize(vDir); float h = max(0.0, d.y);
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.17, h)); c = mix(c, top, smoothstep(0.1, 0.42, h));
        vec2 st = d.xz / (d.y + 0.4) * 110.0; float star = h2(floor(st)); c += step(0.995, star) * smoothstep(0.12, 0.45, h) * (0.6 + 0.5 * sin(time * 2.0 + star * 900.0));
        c += mid * smoothstep(0.45, 0.85, fbm(d.xz / (h + 0.3) * 2.2 + 3.0)) * smoothstep(0.1, 0.4, h) * 0.8;
        c = moon(c, d, normalize(vec3(-0.42, 0.17, -1.0)), 0.085, vec3(1.0, 0.62, 0.34));
        vec2 q = d.xy / (abs(d.z) + 0.55); float r = length(vec2((q.x - 0.35) * 0.62, q.y + 0.5));
        float band = smoothstep(0.57, 0.585, r) * smoothstep(1.02, 0.99, r) * (1.0 - 0.9 * smoothstep(0.014, 0.004, abs(r - 0.82))), grain = smoothstep(0.25, 0.75, fbm(vec2(r * 85.0, 0.5)));
        vec3 ring = mix(vec3(0.5, 0.3, 0.22), vec3(0.95, 0.7, 0.46), grain) * mix(0.25, 0.85, smoothstep(-0.7, 0.7, q.x));
        c = mix(c, ring, band * (0.4 + 0.55 * grain) * smoothstep(0.01, 0.16, h) * smoothstep(0.3, -0.1, d.z));
        c = moon(c, d, normalize(vec3(0.1, 0.21, -1.0)), 0.022, vec3(0.9, 0.96, 1.0));
        float g = max(0.0, dot(d, sunDir)); c += sunColor * (pow(g, 20.0) * 0.3 + pow(g, 220.0) * 0.8 + smoothstep(0.9993, 0.9997, g) * 6.0);
        gl_FragColor = vec4(c, 1.0); ${OUT} }` }));
  sky.renderOrder = 1; sky.frustumCulled = false; scene.add(sky);

  const flat = 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  // --- marea de nori ---
  const strike = { value: new THREE.Vector3() };
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(900, 460), new THREE.ShaderMaterial({ uniforms: { noiseMap, time, horizon: { value: horizon }, strike }, vertexShader: flat,
    fragmentShader: `uniform float time; uniform vec3 horizon, strike; varying vec3 vW; ${NOISE}
      void main() { float vD = distance(vW, cameraPosition); vec2 p = vW.xz * vec2(0.05, 0.035); p += (fbm(p * 0.7 + time * 0.03) - 0.5) * 3.4 + vec2(time * 0.08, 0.0);
        float n = fbm(p), lit = (n - fbm(p + vec2(-0.12, 0.3))) * 3.2;
        vec3 c = mix(vec3(0.24, 0.09, 0.1), vec3(0.78, 0.36, 0.13), smoothstep(0.28, 0.5, n)); c = mix(c, vec3(1.0, 0.78, 0.46), smoothstep(0.48, 0.72, n));
        c *= (0.85 + lit) * 0.6; float glow = exp(-dot(vW.xz - strike.xy, vW.xz - strike.xy) / 260.0) * strike.z; c += vec3(0.65, 0.8, 1.4) * glow * (0.5 + n * 1.6);
        gl_FragColor = vec4(mix(max(c, 0.0), horizon, smoothstep(50.0, 300.0, vD)), 1.0); ${OUT} }` }));
  clouds.rotation.x = -Math.PI / 2; clouds.position.y = CLOUDS; clouds.frustumCulled = false; clouds.renderOrder = .9; scene.add(clouds);

  // --- inelele prin care aleargă copilul ---
  const eyeZ = { value: 0 };
  const ringPlane = new THREE.Mesh(new THREE.PlaneGeometry(320, 280), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { noiseMap, eyeZ, horizon: { value: horizon } }, vertexShader: flat,
    fragmentShader: `uniform float eyeZ; uniform vec3 horizon; varying vec3 vW; ${NOISE}
      void main() { float vD = distance(vW, cameraPosition), r = length(vec2(vW.x + 300.0, vW.z - eyeZ)) - 300.0; float wide = smoothstep(0.4, 0.62, fbm(vec2(r * 0.32, 3.0))), fine = n2(vec2(r * 2.6, 1.0)), grain = n2(vW.xz * vec2(1.7, 0.9));
        float a = 0.62 * wide * (0.2 + 0.5 * fine) * (0.4 + 0.8 * grain) * smoothstep(3.2, 6.5, abs(vW.x)) * smoothstep(150.0, 60.0, vD);
        gl_FragColor = vec4(mix(mix(vec3(0.24, 0.26, 0.62), vec3(0.72, 0.62, 0.66), fine), horizon, smoothstep(40.0, 150.0, vD)), a); ${OUT} }` }));
  ringPlane.rotation.x = -Math.PI / 2; ringPlane.position.y = -2.6; ringPlane.frustumCulled = false; scene.add(ringPlane);

  // --- materiale și forme ---
  const [iceMap, iceGlow] = iceTextures();
  const slabMat = new THREE.MeshStandardMaterial({ map: iceMap, emissiveMap: iceGlow, emissive: '#37c8ff', emissiveIntensity: 1.1, roughness: .5, metalness: .05 });
  const iceMat = rimmed(new THREE.MeshStandardMaterial({ color: '#7fb2e0', emissive: '#16335f', emissiveIntensity: .7, roughness: .3, flatShading: true }), '#8fd8ff', .9);
  const hazardMat = rimmed(new THREE.MeshStandardMaterial({ color: '#c0307f', emissive: theme.hazard, emissiveIntensity: .5, roughness: .25, flatShading: true }), '#ffb0ea', 1.6);
  const violetMat = rimmed(new THREE.MeshStandardMaterial({ color: '#6a4fd0', emissive: '#3a22a8', emissiveIntensity: .7, roughness: .3, flatShading: true }), '#b9a2ff', 1.1);
  const w = LANE / 2 - .09, h = ROW / 2 - .1, c = .3, shape = new THREE.Shape([[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]].map(([x, y]) => new THREE.Vector2(x, y)));
  const top = new THREE.ExtrudeGeometry(shape, { depth: .3, bevelEnabled: true, bevelThickness: .06, bevelSize: .06, bevelSegments: 1 }).rotateX(-Math.PI / 2).translate(0, -.36, 0);
  const root = new THREE.ConeGeometry(.78, 1.5, 6).toNonIndexed().rotateX(Math.PI).scale(1, 1, 1.4).translate(0, -1.05, 0); root.computeVertexNormals();
  const slabGeo = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const a = top.attributes[k], b = root.attributes[k], all = new Float32Array(a.array.length + b.array.length); all.set(a.array); all.set(b.array, a.array.length); slabGeo.setAttribute(k, new THREE.BufferAttribute(all, a.itemSize)); }
  const chunkGeos = [1, 2, 3].map(n => rockGeometry(n * 17, 1, .8)), fx = createFx(scene, { ...theme, rock: iceMat, shardSeed: 23, light });
  const wind = createWind(scene, { tint: '#d8ecff', count: light ? 200 : 360, drift: .3, base: .16 });

  // Bucăți de gheață care plutesc de o parte și de alta.
  const COUNT = light ? 60 : 110, floats = new THREE.InstancedMesh(chunkGeos[1], iceMat, COUNT), o = new THREE.Object3D(); floats.frustumCulled = false; scene.add(floats);
  const bits = Array.from({ length: COUNT }, () => { const far = Math.random(); return { x: pick([-1, 1]) * (6 + far * 46), y: -5 + Math.random() * (6 + far * 15), z: -Math.random() * 150, a: Math.random() * 6, w: R(.6), size: .25 + Math.random() ** 3 * (1.2 + far * 3.4) }; });

  const spires = [1, 2, 3].map(n => crystals(6, .42, n)), spikes = [4, 5].map(n => crystals(7, .36, n));
  const arches = [1, 2].map(k => cluster(Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (i + .5) / 13; o.position.set(Math.cos(a) * 7.4, Math.sin(a) * 7.2 - 1.6, R(.4)); o.rotation.set(R(3), R(3), a); o.scale.set(.95 + R(.2), 1.15 + R(.2), .9 + R(.2)); o.updateMatrix(); return { geo: chunkGeos[(i + k) % 3], matrix: o.matrix.clone() }; })));

  const beamGeo = new THREE.CylinderGeometry(.13, .13, 5.9, 10).rotateZ(Math.PI / 2), beamMat = new THREE.MeshBasicMaterial({ color: color(theme.wave).multiplyScalar(3.2) });
  const haloGeo = new THREE.PlaneGeometry(6.4, 1.7), haloMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { tint: { value: color(theme.wave) }, time },
    vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 tint; uniform float time; varying vec2 vU; void main() { float y = abs(vU.y - 0.5) * 2.0; gl_FragColor = vec4(tint * pow(max(0.0, 1.0 - y), 2.5) * (0.9 + 0.25 * sin(vU.x * 40.0 + time * 20.0)) * smoothstep(0.0, 0.06, vU.x) * smoothstep(1.0, 0.94, vU.x), 1.0); ${OUT} }` });
  const markGeo = new THREE.PlaneGeometry(1.7, 5).rotateX(-Math.PI / 2), markMat = new THREE.MeshBasicMaterial({ color: color('#b58cff').multiplyScalar(2), transparent: true, opacity: 0, depthWrite: false });
  const boltGeo = new THREE.PlaneGeometry(3, 34).translate(0, 17, 0), boltMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { noiseMap, time },
    vertexShader: 'varying vec2 vU; varying float vS; void main() { vU = uv; vS = modelMatrix[3].x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float time; varying vec2 vU; varying float vS; ${NOISE}
      void main() { float k = floor(time * 18.0) * 3.7 + vS, y = vU.y, bend = (n2(vec2(y * 9.0, k)) - 0.5) * 0.5 + (n2(vec2(y * 30.0, k + 5.0)) - 0.5) * 0.16; bend *= smoothstep(0.0, 0.08, y);
        float d = abs(vU.x - 0.5 - bend * 0.8), core = smoothstep(0.03, 0.0, d), glow = pow(max(0.0, 1.0 - d * 3.2), 4.0);
        gl_FragColor = vec4((vec3(1.0) * core * 5.0 + vec3(0.55, 0.35, 1.3) * glow) * smoothstep(1.0, 0.8, y), 1.0); ${OUT} }` });

  const add = (e, m, lane) => { if (lane !== undefined) m.userData.lane = lane; scene.add(m); e.meshes.push(m); return m; };
  const smash = (e, m) => { fx.blast(m.position.x, .7, m.position.z, 1.1, .9); scene.remove(m); e.meshes.splice(e.meshes.indexOf(m), 1); };
  const types = {
    // Cristale care țâșnesc din gheață.
    crystal: {
      lanes: p => (p > .15 && Math.random() < .5 ? 2 : 1),
      spawn(e, z) { for (const l of e.lanes) { const m = add(e, new THREE.Mesh(pick(spikes).geo, hazardMat), l); m.position.set(laneX(l), -.05, z); m.rotation.y = Math.random() * 6; m.scale.set(1.05, .22, 1.05); m.castShadow = true; } },
      update(e, dt, ahead, eta) {
        if (e.state === 0 && eta < 2.5) { e.state = 1; audio.crack(); e.meshes.forEach(m => fx.sparks(m.position.x, .2, m.position.z, 8, .7)); }
        if (e.state === 1 && e.t < 1) { e.t = Math.min(1, e.t + dt / .35); const k = e.t, up = 1 - (1 - k) ** 3 + Math.sin(k * Math.PI) * .25; e.meshes.forEach(m => { m.scale.y = lerp(.22, 1.3, up); }); }
      },
      hit(e, ahead) { const m = laneHit(e, ahead, .85, 1.35); if (m) smash(e, m); return !!m; },
    },
    // Undă de lumină care vine pe toată lățimea: se sare.
    wave: {
      jump: true, early: 2.3, vel: 9,
      spawn(e, z) { e.halo = add(e, new THREE.Mesh(haloGeo, haloMat)); e.beam = add(e, new THREE.Mesh(beamGeo, beamMat)); e.halo.position.set(0, .45, z); e.beam.position.set(0, .45, z); },
      update(e, dt, ahead) {
        if (!e.state && ahead < s.speed * this.early) { e.state = 1; e.vel = this.vel * kit.pace; audio.whoosh(.3); }
        e.halo.position.z = e.beam.position.z = -e.d; if (e.state && ahead > -2 && Math.random() < dt * 40) fx.sparks(R(2.8), .4, -e.d, 1, .35);
      },
      hit(e, ahead) { if (Math.abs(ahead) > .6 || s.y > .72) return false; fx.sparks(s.x, .5, -e.d, 26, 1); return true; },
    },
    // Bolovan de gheață care se rostogolește pe o bandă.
    roller: {
      lanes: 1, early: 2.6, vel: 8,
      spawn(e, z) { const m = add(e, new THREE.Mesh(chunkGeos[0], iceMat), e.lanes[0]); m.position.set(laneX(e.lanes[0]), .92, z); m.scale.setScalar(1.05); m.castShadow = true; const core = new THREE.Mesh(spikes[0].geo, hazardMat); core.scale.setScalar(.95); core.position.y = -.2; m.add(core); },
      update(e, dt, ahead) {
        const m = e.meshes[0]; if (!m) return; if (!e.state && ahead < s.speed * this.early) { e.state = 1; e.vel = this.vel * kit.pace; audio.boom(.3); }
        m.position.z = -e.d; m.rotation.x += e.vel * dt * 1.1; m.position.y = .92 + Math.abs(Math.sin(e.d * .8)) * .12; if (e.state && ahead > 0 && Math.random() < dt * 14) fx.dust(m.position.x, .1, m.position.z - .8, 1, .7);
      },
      hit(e, ahead) { const m = laneHit(e, ahead, 1.05, 1.5); if (m) smash(e, m); return !!m; },
    },
    // Fulgere care lovesc una sau două benzi.
    bolt: {
      lanes: p => (p > .5 ? 2 : 1),
      spawn(e, z) { e.marks = e.lanes.map(l => { const m = add(e, new THREE.Mesh(markGeo, markMat.clone())); m.position.set(laneX(l), .05, z); return m; }); },
      update(e, dt, ahead, eta) {
        if (!e.state) { const k = smooth(-eta, -2.5, -1.9) * (.35 + .3 * Math.sin(time.value * 18)); e.marks.forEach(m => { m.material.opacity = k; }); }
        if (!e.state && eta < .95) { e.state = 1; for (const l of e.lanes) { const m = add(e, new THREE.Mesh(boltGeo, boltMat), l); m.position.set(laneX(l), 0, -e.d); fx.blast(laneX(l), .1, -e.d, .8, .5); } audio.crack(); audio.boom(.6); e.marks.forEach(m => { m.material.opacity = .55; }); }
      },
      hit: (e, ahead) => e.state === 1 && !!laneHit(e, ahead, 1.1, 99),
    },
  };
  let next = {};

  return {
    fx, sunDir, fog: { color: horizon, near: 30, far: 190, storm: 150 }, types, ground: () => CLOUDS, debris: 3.5, gate: '#b9a2ff', rays: [1.15, .95, .65], sound: 'saturn',
    suit: { cloth: '#f08a3c', pack: '#22336b' }, gravity: 24, jump: 11, slab: { geo: slabGeo, mat: slabMat, paint: (q, shade) => q.set('#8fb9e4').multiplyScalar(shade), fall: 9 },
    lights: { sun: ['#fff0d2', 2.4], rim: ['#9ecbff', 1.3], sky: '#8fa8ff', ground: '#e08a3a', ambient: 1.25 },
    bag: p => ['crystal', 'crystal', 'gap', 'roller', ...(p > .1 ? ['wave', 'crystal'] : []), ...(p > .25 ? ['bolt', 'bolt', 'split'] : []), ...(p > .6 ? ['bolt', 'wave', 'roller', 'gap'] : [])],
    reset() { next = { comet: 1.5, flash: 1, arch: 40 }; bits.forEach(b => { b.z = -Math.random() * 150; }); strike.value.set(0, 0, 0); },
    decorate(d) {
      if (d > next.arch) { next.arch = d + 60 + Math.random() * 40; const m = breakable(pick(arches), iceMat); m.position.set(0, 0, -d); scene.add(m); return { meshes: [m], at: 9 + Math.random() * 9, gap: 6 }; }
      const m = breakable(pick(spires), Math.random() < .4 ? violetMat : iceMat); m.position.set(pick([-1, 1]) * (5.4 + Math.random() * 8), -3.4 + Math.random() * 3.4, -d); m.rotation.set(R(.3), Math.random() * 6, R(.35)); m.scale.setScalar(1.6 + Math.random() * 2.6); scene.add(m);
      return { meshes: [m], at: Math.random() < .7 ? 14 + Math.random() * 18 : -99, gap: 5 + Math.random() * 8 };
    },
    // În gravitația mică, bucățile plutesc în lături înainte să cadă.
    crumble(m) {
      const { x, z } = m.position; fx.sparks(x, 1.5, z, 16, 1); fx.shards(x || R(5), 3, z, 10, .9); fx.shake = Math.max(fx.shake, .26); audio.crack(); audio.boom(.24);
      return q => ({ vx: (Math.sign(q.position.x) || 1) * (1.5 + Math.random() * 4), vy: 1 + Math.random() * 3.5, vz: R(3), wx: R(2.4), wz: R(2.4), life: 3 });
    },
    slabFx(x, z, gap) { if (gap) { fx.sparks(x, 0, z, 6, .6); fx.dust(x, -.2, z, 2, .9); } else if (Math.random() < .3) fx.sparks(x, -.4, z, 3, .5); },
    update(dt, z, p, storm, running) {
      sky.position.z = z; clouds.position.z = z - 170; ringPlane.position.z = z - 110; eyeZ.value = z; wind.storm.value = storm * .6; wind.flow.value = time.value; wind.eye.value.copy(kit.eye);
      bits.forEach((b, i) => { if (b.z > z + 14) b.z -= 150; b.a += b.w * dt; o.position.set(b.x, b.y, b.z); o.rotation.set(b.a, b.a * .6, 0); o.scale.setScalar(b.size); o.updateMatrix(); floats.setMatrixAt(i, o.matrix); }); floats.instanceMatrix.needsUpdate = true;
      strike.value.z *= Math.exp(-4 * dt); next.flash -= dt; if (next.flash <= 0 && !calm) { next.flash = lerp(3, 1.1, p) * (.5 + Math.random()); strike.value.set(R(60), z - 30 - Math.random() * 90, 1.6); audio.boom(.12); }
      next.comet -= dt;
      if (next.comet <= 0 && running) {
        next.comet = lerp(2.8, .9, p) * (.6 + Math.random() * .8);
        const side = pick([-1, 1]), x = side * (12 + Math.random() * 30), tz = z - 30 - Math.random() * 60, m = new THREE.Mesh(pick(chunkGeos), iceMat), T = 1.3; m.position.set(x + side * 16, 34, tz - 26); m.scale.setScalar(1 + Math.random() * 1.4); scene.add(m);
        fall({ m, life: T, fire: true, vx: -side * 16 / T, vy: (CLOUDS - 34) / T, vz: 26 / T, wx: 3, wz: 2, land() { fx.blast(x, CLOUDS + 1, tz, 2.4, .2); strike.value.set(x, tz, 2.4); audio.boom(.3); } });
      }
      if (Math.random() < dt * (light ? 16 : 28)) fx.ember(R(12), -1 + Math.random() * 4, z - 4 - Math.random() * 26);
    },
    samples: () => [[spikes[0].geo, hazardMat], [chunkGeos[0], iceMat], [beamGeo, beamMat], [haloGeo, haloMat], [markGeo, markMat], [boltGeo, boltMat]].map(([g, m]) => new THREE.Mesh(g, m)),
  };
}
