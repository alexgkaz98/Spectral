import * as THREE from 'three';

// Zgomot pentru forme (în cod) și pentru culori (pe placa video).
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
export function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = t => t * t * (3 - 2 * t);
  const u = s(x - i), v = s(y - j), w = s(z - k), mix = (a, b, t) => a + (b - a) * t;
  const face = c => mix(mix(hash(i, j, c), hash(i + 1, j, c), u), mix(hash(i, j + 1, c), hash(i + 1, j + 1, c), u), v);
  return mix(face(k), face(k + 1), w);
}


export const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const pick = a => a[Math.random() * a.length | 0], R = a => (Math.random() * 2 - 1) * a;
export const color = c => new THREE.Color(c);

// Zgomotul se calculează o singură dată într-o textură care se repetă la 32 de unități.
// E mult mai ieftin pe telefon decât calculul lui pentru fiecare pixel, la fiecare cadru.
function noiseTexture() {
  const N = 256, half = THREE.DataUtils.toHalfFloat, data = new Uint16Array(N * N * 4), grid = new Float32Array(128 * 128);
  for (let i = 0; i < grid.length; i++) grid[i] = Math.random();
  const s = t => t * t * (3 - 2 * t);
  const value = (x, y, period, o) => {
    const i = Math.floor(x), j = Math.floor(y), u = s(x - i), v = s(y - j), g = (a, b) => grid[((a % period) + o) % 128 + 128 * (((b % period) + o * 3) % 128)];
    return lerp(lerp(g(i, j), g(i + 1, j), u), lerp(g(i, j + 1), g(i + 1, j + 1), u), v);
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / 8, v = y / 8, a = value(u, v, 32, 0), k = (y * N + x) * 4;
    data[k] = half(a); data[k + 1] = half(a * .55 + value(u * 2, v * 2, 64, 17) * .3 + value(u * 4, v * 4, 128, 41) * .15); data[k + 2] = 0; data[k + 3] = half(1);
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
export const noiseMap = { value: noiseTexture() };
export const NOISE = `uniform sampler2D noiseMap;
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p) { return texture2D(noiseMap, p / 32.0).r; }
  float fbm(vec2 p) { return texture2D(noiseMap, p / 32.0).g; }`;
export const OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
