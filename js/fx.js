import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise3, color, OUT } from './noise.js';

// Efecte refolosibile: praf, scântei, bucăți de rocă, unde de șoc.
export function rockGeometry(seed, detail = 2, rough = .55) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise3(v.x * 1.4 + seed, v.y * 1.4, v.z * 1.4) + noise3(v.x * 3.5, v.y * 3.5 + seed, v.z * 3.5) * .4;
    v.multiplyScalar(1 - rough / 2 + n * rough); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}

// Particule moi, într-un singur desen pe ecran.
function particlePool(scene, max, blending, glow, biggest) {
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('tint', new THREE.BufferAttribute(col, 4)); geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const uniforms = { scale: { value: 600 } };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending,
    vertexShader: `attribute vec4 tint; attribute float size; uniform float scale; varying vec4 vTint;
      void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vTint = tint; vTint.a *= smoothstep(0.6, 3.0, -p.z);
        gl_PointSize = min(size * scale / max(0.1, -p.z), ${biggest}); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec4 vTint;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = ${glow ? 'pow(max(0.0, 1.0 - d), 1.6)' : 'smoothstep(1.0, 0.1, d)'};
        if (a * vTint.a < 0.004) discard; gl_FragColor = vec4(vTint.rgb, a * vTint.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  points.frustumCulled = false; scene.add(points);
  const list = Array.from({ length: max }, () => ({ life: 0 })); let next = 0;
  return {
    uniforms,
    emit(x, y, z, vx, vy, vz, life, s0, s1, color, alpha, gravity = 0, drag = 0) {
      Object.assign(list[next = (next + 1) % max], { x, y, z, vx, vy, vz, life, max: life, s0, s1, r: color.r, g: color.g, b: color.b, alpha, gravity, drag });
    },
    clear() { list.forEach(q => { q.life = 0; }); },
    update(dt) {
      for (let i = 0; i < max; i++) {
        const q = list[i]; if (q.life <= 0) { size[i] = 0; col[i * 4 + 3] = 0; continue; }
        q.life -= dt; const t = 1 - Math.max(0, q.life) / q.max, d = Math.exp(-q.drag * dt);
        q.vx *= d; q.vz *= d; q.vy = q.vy * d - q.gravity * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        pos[i * 3] = q.x; pos[i * 3 + 1] = q.y; pos[i * 3 + 2] = q.z;
        col[i * 4] = q.r; col[i * 4 + 1] = q.g; col[i * 4 + 2] = q.b;
        col[i * 4 + 3] = q.alpha * Math.min(1, t * 9) * (1 - t); size[i] = q.s0 + (q.s1 - q.s0) * Math.sqrt(t);
      }
      for (const k of ['position', 'tint', 'size']) geo.attributes[k].needsUpdate = true;
    },
  };
}

export function createFx(scene, { dust, spark, rock, shardSeed = 9, light = false }) {
  const puffs = particlePool(scene, light ? 340 : 520, THREE.NormalBlending, false, light ? '240.0' : '420.0'), sparks = particlePool(scene, light ? 460 : 640, THREE.AdditiveBlending, true, '300.0');
  const few = light ? .65 : 1;
  const dustColor = new THREE.Color(dust), sparkColor = new THREE.Color(spark).multiplyScalar(3);
  const R = a => (Math.random() * 2 - 1) * a, m4 = new THREE.Object3D();

  const N = 220, shards = new THREE.InstancedMesh(rockGeometry(shardSeed, 0, .8), rock, N);
  shards.frustumCulled = false; shards.castShadow = true; scene.add(shards);
  const bits = Array.from({ length: N }, () => ({ life: 0 })); let nextBit = 0;

  const rings = Array.from({ length: 5 }, () => {
    const m = new THREE.Mesh(new THREE.RingGeometry(.78, 1, 48), new THREE.MeshBasicMaterial({
      color: sparkColor, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return m;
  });
  let nextRing = 0;
  const flash = new THREE.PointLight(spark, 0, 45, 1.4); scene.add(flash);

  const fx = {
    shake: 0,
    dust(x, y, z, n, power = 1) {
      for (let i = 0; i < n * few; i++) puffs.emit(x + R(.5 * power), y + Math.random() * .3, z + R(.5 * power), R(2.2 * power), Math.random() * 1.8 * power, R(2.2 * power),
        .6 + Math.random() * .8 * power, .4 * power, 2 * power, dustColor, .5, -.2, 1.8);
    },
    sparks(x, y, z, n, power = 1) {
      for (let i = 0; i < n; i++) sparks.emit(x, y, z, R(8 * power), Math.random() * 9 * power, R(8 * power), .4 + Math.random() * .7, .2 * power, .03, sparkColor, 1, 14, .6);
    },
    ember(x, y, z) { sparks.emit(x, y, z, R(1.4) - 1, .5 + Math.random() * 1.6, R(1) + 1.5, 1.6 + Math.random() * 1.6, .07 + Math.random() * .09, .03, sparkColor, .9, -.2, .2); },
    jet(x, y, z, k) {
      for (let i = 0; i < 3; i++) sparks.emit(x + R(.25), y, z + R(.25), R(1.7), (7 + Math.random() * 7) * k, R(1.7), .9 + Math.random() * .5, .55, .1, sparkColor, .9, 13, .1);
      if (Math.random() < .25) puffs.emit(x, y + 1, z, R(1), 2.5, R(1), 1.4, .8, 3, dustColor, .35, -.3, .8);
    },
    trail(x, y, z, s) {
      sparks.emit(x + R(.3 * s), y + R(.3 * s), z + R(.3 * s), R(1), R(1), R(1), .5, 1.5 * s, .2, sparkColor, .7);
      puffs.emit(x, y, z, R(1), R(1), R(1), 1.2, .8 * s, 2.6 * s, dustColor, .4);
    },
    shards(x, y, z, n, power = 1, scale = 1) {
      for (let i = 0; i < n; i++) Object.assign(bits[nextBit = (nextBit + 1) % N], { life: 1.6 + Math.random(), x: x + R(.5), y: y + Math.random() * .5, z: z + R(.5),
        vx: R(6 * power), vy: (2 + Math.random() * 8) * power, vz: R(6 * power) - 3 * power, a: Math.random() * 6, w: R(12), s: (.07 + Math.random() ** 2 * .34) * scale });
    },
    // Explozie completă; „far” o face mai mare și fără zguduit puternic.
    blast(x, y, z, power = 1, shake = .5) {
      fx.shards(x, y, z, Math.round(16 * power), .7 + power * .4, .8 + power * .3); fx.dust(x, y, z, Math.round(14 * power), .8 + power);
      fx.sparks(x, y + .2, z, Math.round(18 * power), .6 + power * .4);
      const r = rings[nextRing = (nextRing + 1) % rings.length];
      Object.assign(r.userData, { t: 0, power }); r.position.set(x, y + .12, z); r.visible = true;
      flash.position.set(x, y + 1.5, z); flash.intensity = 60 * power; fx.shake = Math.min(1, Math.max(fx.shake, shake));
    },
    clear() { puffs.clear(); sparks.clear(); bits.forEach(b => { b.life = 0; }); rings.forEach(r => { r.visible = false; }); flash.intensity = 0; fx.shake = 0; },
    setScale(h, fov) { puffs.uniforms.scale.value = sparks.uniforms.scale.value = h / (2 * Math.tan(fov * Math.PI / 360)); },
    update(dt) {
      puffs.update(dt); sparks.update(dt);
      flash.intensity *= Math.exp(-7 * dt); fx.shake = Math.max(0, fx.shake - dt * 1.5);
      for (const r of rings) if (r.visible) {
        const u = r.userData; u.t += dt * 1.9; r.scale.setScalar(.5 + u.t * 6 * u.power); r.material.opacity = .5 * (1 - u.t) ** 2; if (u.t >= 1) r.visible = false;
      }
      for (let i = 0; i < N; i++) {
        const b = bits[i];
        if (b.life > 0) {
          b.life -= dt; b.vy -= 17 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.a += b.w * dt;
          if (b.y < b.s && b.vy < 0) { b.y = b.s; b.vy *= -.35; b.vx *= .6; b.vz *= .6; b.w *= .5; }
          m4.position.set(b.x, b.y, b.z); m4.rotation.set(b.a, b.a * .7, 0); m4.scale.setScalar(b.s * Math.min(1, b.life * 3));
        } else { m4.position.set(0, -50, 0); m4.scale.setScalar(0); }
        m4.updateMatrix(); shards.setMatrixAt(i, m4.matrix);
      }
      shards.instanceMatrix.needsUpdate = true;
    },
  };
  return fx;
}

// Un obiect mare (stâlp, arc) desenat dintr-o bucată, care ține minte părțile în care se poate rupe.
export function cluster(list) {
  const parts = list.map(({ geo, matrix }) => ({ geo, matrix })), geo = mergeGeometries(list.map(p => { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g.applyMatrix4(p.matrix); }));
  return { geo, parts };
}

// Dâre fine purtate de vânt în jurul camerei.
export function createWind(scene, { tint, count, drift = 1, base = .12 }) {
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) { const v = [Math.random(), Math.random(), Math.random()]; pos.set([...v, ...v], i * 6); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('end', new THREE.BufferAttribute(new Float32Array(count * 2).map((_, i) => i % 2), 1));
  const uniforms = { eye: { value: new THREE.Vector3() }, flow: { value: 0 }, storm: { value: 0 }, tint: { value: color(tint).multiplyScalar(1.7) } };
  const lines = new THREE.LineSegments(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms,
    vertexShader: `attribute float end; uniform vec3 eye; uniform float flow, storm; varying float vA;
      void main() { vec3 box = vec3(26.0, 9.0, 44.0); vec3 w = position * box; w.x -= flow * (4.0 + position.y * 5.0) * ${drift.toFixed(1)}; w.z += flow * 6.0;
        vec3 o = eye - vec3(13.0, 3.5, 40.0); w = mod(w - o, box) + o; w += vec3(-0.35 * ${drift.toFixed(1)}, 0.05, 0.9) * end * (0.4 + storm);
        vec4 p = viewMatrix * vec4(w, 1.0); vA = (${base.toFixed(2)} + storm * 0.5) * (1.0 - end) * smoothstep(0.5, 4.0, -p.z); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 tint; varying float vA; void main() { gl_FragColor = vec4(tint, vA); ${OUT} }` }));
  lines.frustumCulled = false; scene.add(lines); return uniforms;
}
