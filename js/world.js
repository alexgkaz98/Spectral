import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { PLANETS, drawPlanet } from './planets.js';

export const HALF = 1.7, HEIGHT = 2.9, START = 5, END = -34;
const DOOR_W = 1.3, DOOR_H = 2.35;

const canvas = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h); return c;
};
const texture = (c, repeat) => {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

// Tencuială veche, cu urme care se scurg pe verticală.
const plaster = () => texture(canvas(512, 512, (g, w, h) => {
  g.fillStyle = '#77756e'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * w, y = Math.random() * h, len = 30 + Math.random() * 260;
    const s = g.createLinearGradient(0, y, 0, y + len), c = Math.random() < .72 ? '18,17,14' : '190,186,172';
    s.addColorStop(0, `rgba(${c},0)`); s.addColorStop(.3, `rgba(${c},.09)`); s.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = s; g.fillRect(x, y, .6 + Math.random() * 4, len);
  }
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * .16})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}), true);

const ceilingTiles = () => texture(canvas(256, 256, (g, w) => {
  g.fillStyle = '#5c5b56'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 1800; i++) { g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); }
  g.strokeStyle = '#191917'; g.lineWidth = 7; g.strokeRect(0, 0, w, w);
}), true);

// Podea udă: reflexia coridorului, întinsă pe verticală și tulburată.
function wetFloor() {
  const length = START - END;
  const floor = new Reflector(new THREE.PlaneGeometry(HALF * 2, length), {
    textureWidth: 512, textureHeight: 512, multisample: 0,
    shader: {
      name: 'WetFloor',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
        torch: { value: new THREE.Vector3() } }, // x, z și unghiul lanternei
      vertexShader: `
        uniform mat4 textureMatrix; varying vec4 vProj; varying vec3 vWorld;
        void main() {
          vProj = textureMatrix * vec4(position, 1.0);
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform vec3 torch; varying vec4 vProj; varying vec3 vWorld;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          vec2 uv = vProj.xy / vProj.w;
          float worn = noise(vWorld.xz * 1.7) * 0.6 + noise(vWorld.xz * 7.0) * 0.4;
          uv.x += (noise(vWorld.xz * vec2(9.0, 5.0)) - 0.5) * 0.016;
          float jitter = hash(gl_FragCoord.xy) - 0.5;
          vec3 sum = vec3(0.0);
          for (int i = 0; i < 9; i++) {
            float o = (float(i) - 4.0 + jitter) / 4.0;
            sum += min(texture2D(tDiffuse, uv + vec2(o * 0.004, o * (0.03 + 0.05 * worn))).rgb, vec3(3.0));
          }
          vec3 view = normalize(cameraPosition - vWorld);
          float shine = mix(0.3, 0.95, pow(1.0 - view.y, 3.0)) * mix(0.55, 1.0, worn);
          vec2 tile = abs(fract(vWorld.xz / vec2(0.85, 0.85)) - 0.5);
          float seam = smoothstep(0.485, 0.497, max(tile.x, tile.y));
          vec3 c = sum / 9.0 * shine * (1.0 - seam * 0.5) + vec3(0.0022, 0.0021, 0.002) * worn;
          vec2 rel = vWorld.xz - torch.xy, dir = vec2(-sin(torch.z), -cos(torch.z));
          float ahead = dot(rel, dir), across = length(rel - dir * ahead);
          float pool = smoothstep(0.35 + ahead * 0.42, 0.0, across) * smoothstep(0.3, 1.6, ahead) / (1.0 + ahead * ahead * 0.22);
          c += vec3(1.0, 0.86, 0.62) * pool * 0.10 * (0.5 + worn) * (1.0 - seam * 0.7);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  });
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = (START + END) / 2;
  return floor;
}

// Lumina care se revarsă pe perete în jurul ușii.
const haloTexture = () => texture(canvas(512, 512, (g, w, h) => {
  const m = 1.0, W = DOOR_W + 2 * m, H = DOOR_H + 2 * m;
  const x = m / W * w, y = m / H * h, dw = DOOR_W / W * w, dh = DOOR_H / H * h;
  g.strokeStyle = '#fff';
  for (const [blur, a, line] of [[70, .5, 12], [30, .55, 7], [9, .8, 4]]) {
    g.filter = `blur(${blur / 2}px)`; g.globalAlpha = a; g.lineWidth = line * 1.6; g.strokeRect(x, y, dw, dh);
  }
}));

// Lacătul desenat peste planeta unei uși încuiate.
function padlock(c, x, y) {
  c.fillStyle = 'rgba(0,0,0,.5)'; c.beginPath(); c.arc(x, y, 182, 0, 7); c.fill();
  c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 20; c.beginPath(); c.arc(x, y - 28, 44, Math.PI, 0); c.lineTo(x + 44, y + 6); c.moveTo(x - 44, y - 28); c.lineTo(x - 44, y + 6); c.stroke();
  c.beginPath(); c.roundRect(x - 72, y, 144, 108, 16); c.fill();
  c.fillStyle = '#16181c'; c.beginPath(); c.arc(x, y + 44, 14, 0, 7); c.fill(); c.fillRect(x - 6, y + 48, 12, 32);
}

function buildDoor(p, halo) {
  const color = new THREE.Color(p.color);
  const g = new THREE.Group();
  g.position.set(p.side * HALF, 0, p.z); g.rotation.y = -p.side * Math.PI / 2; // +z local = spre coridor

  // Golul din spatele ușii: negru până când se deschide.
  const portalMat = new THREE.MeshBasicMaterial({ color: 0, side: THREE.BackSide, fog: false });
  const portal = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W, DOOR_H, 1.5), portalMat);
  portal.position.set(0, DOOR_H / 2, -.76); g.add(portal);

  const hinge = new THREE.Group(); hinge.position.set(-DOOR_W / 2, 0, -.07); g.add(hinge);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W - .02, DOOR_H - .02, .05),
    new THREE.MeshStandardMaterial({ color: '#34332f', roughness: .55, metalness: .25 }));
  slab.position.set(DOOR_W / 2, DOOR_H / 2, 0); hinge.add(slab);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.035, 16, 12),
    new THREE.MeshStandardMaterial({ color: '#aaa69a', roughness: .25, metalness: .8 }));
  knob.position.set(DOOR_W - .11, 1.02, .06); hinge.add(knob);

  // Numele și planeta, invizibile până când copilul ajunge în dreptul ușii.
  const label = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_W, DOOR_W),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, map: texture(canvas(1024, 1024, c => {
      const locked = !p.playable, y = locked ? 670 : 800; drawPlanet(c, p, 512, locked ? 270 : 330, p.ring ? 165 : locked ? 180 : 200);
      if (locked) padlock(c, 512, 270);
      c.textAlign = 'center'; c.fillStyle = '#fff'; c.shadowColor = p.color; c.shadowBlur = 50;
      c.font = '400 210px Jost, "Century Gothic", sans-serif';
      for (let i = 0; i < 2; i++) c.fillText(p.name, 512, y, 960);
      if (locked) { c.font = '400 104px Jost, "Century Gothic", sans-serif'; c.fillText('În curând', 512, 820); }
    })) }));
  label.position.set(DOOR_W / 2, 1.63, .03); hinge.add(label);

  const stripMat = new THREE.MeshBasicMaterial({ color });
  const strip = (w, h, x, y) => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(w, h, .05), stripMat); s.position.set(x, y, .01); g.add(s);
  };
  strip(.035, DOOR_H, -DOOR_W / 2, DOOR_H / 2); strip(.035, DOOR_H, DOOR_W / 2, DOOR_H / 2);
  strip(DOOR_W + .035, .035, 0, DOOR_H); strip(DOOR_W, .02, 0, .01);

  const haloMat = new THREE.MeshBasicMaterial({ map: halo, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_W + 2, DOOR_H + 2), haloMat);
  glow.position.set(0, DOOR_H / 2, .012); g.add(glow);

  const light = new THREE.PointLight(color, 3, 7, 1.8);
  light.position.set(0, 1.3, .55); g.add(light);

  return {
    ...p, planet: p, group: g, focus: 0, open: 0,
    update(dt, time, focused, opening) {
      this.focus += ((focused ? 1 : 0) - this.focus) * Math.min(1, dt * 2.6);
      this.open += ((opening ? 1 : 0) - this.open) * Math.min(1, dt * 2.4);
      const breathe = 1 + Math.sin(time * 1.3 + p.z) * .1, f = this.focus, o = this.open;
      stripMat.color.copy(color).multiplyScalar(1.7 * breathe + f + o * 2);
      haloMat.opacity = Math.min(1, .62 * breathe + f * .25);
      light.intensity = 3 * breathe + f * 1.5 + o * 16;
      label.material.opacity = THREE.MathUtils.smoothstep(f, .35, .95);
      hinge.rotation.y = o * 1.75;
      portalMat.color.copy(color).multiplyScalar(o * 2.2);
    },
  };
}

function hoodedFigure() {
  const g = new THREE.Group(), black = new THREE.MeshBasicMaterial({ color: '#000' });
  const robe = new THREE.Mesh(new THREE.LatheGeometry(
    [[.36, 0], [.33, .3], [.27, .9], [.25, 1.3], [.23, 1.5], [.1, 1.62], [.13, 1.72], [.12, 1.85], [.05, 1.97], [0, 2]]
      .map(([x, y]) => new THREE.Vector2(x, y)), 24), black);
  robe.scale.z = .7; g.add(robe); return g;
}

export function createWorld(scene) {
  const length = START - END, mid = (START + END) / 2, wallTex = plaster();
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, bumpMap: wallTex, bumpScale: 1.2, roughness: .62 });
  const railMat = new THREE.MeshStandardMaterial({ color: '#4b4841', roughness: .5 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#22211f', roughness: .7 });

  // O bucată de perete între z0 și z1 (z0 > z1), cu textura la scară constantă.
  const wall = (side, z0, z1, y0, y1) => {
    const w = z0 - z1, geo = new THREE.PlaneGeometry(w, y1 - y0), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w + z1) / 2.4, (y0 + uv.getY(i) * (y1 - y0)) / 2.9);
    const m = new THREE.Mesh(geo, wallMat);
    m.position.set(side * HALF, (y0 + y1) / 2, (z0 + z1) / 2); m.rotation.y = -side * Math.PI / 2; scene.add(m);
  };
  const box = (mat, w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); scene.add(m); return m;
  };
  for (const side of [-1, 1]) {
    let z = START;
    const segment = to => {
      wall(side, z, to, 0, HEIGHT);
      box(railMat, .07, .24, z - to - .24, side * (HALF - .035), .95, (z + to) / 2);
      box(trimMat, .03, .13, z - to, side * (HALF - .015), .065, (z + to) / 2);
    };
    for (const p of PLANETS.filter(q => q.side === side)) {
      segment(p.z + DOOR_W / 2);
      wall(side, p.z + DOOR_W / 2, p.z - DOOR_W / 2, DOOR_H, HEIGHT);
      z = p.z - DOOR_W / 2;
    }
    segment(END);
    for (let c = START - 2.2; c > END; c -= 6.5) box(wallMat, .1, HEIGHT, .28, side * (HALF - .05), HEIGHT / 2, c);
  }

  const tiles = ceilingTiles(); tiles.repeat.set(4, length / .85);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, length), new THREE.MeshStandardMaterial({ map: tiles, roughness: 1 }));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(0, HEIGHT, mid); 
  const floor = wetFloor(); scene.add(ceiling, floor);

  // Neoane: majoritatea stinse, unul la capăt și unul care pâlpâie.
  const dead = new THREE.MeshStandardMaterial({ color: '#6b6a65', roughness: .4 });
  for (const z of [1, -9, -16]) box(dead, .8, .03, .5, 0, HEIGHT - .015, z);
  const tubeMat = new THREE.MeshBasicMaterial(), endMat = new THREE.MeshBasicMaterial();
  box(tubeMat, .8, .03, .5, 0, HEIGHT - .015, -22.3); box(endMat, .95, .03, .6, 0, HEIGHT - .015, END + 2.2);
  const tubeLight = new THREE.PointLight('#e8efe2', 0, 8, 1.8); tubeLight.position.set(0, HEIGHT - .3, -22.3);
  const endLight = new THREE.PointLight('#f1eee0', 0, 15, 1.5); endLight.position.set(0, HEIGHT - .4, END + 2.2);
  scene.add(tubeLight, endLight, new THREE.HemisphereLight('#8b93a0', '#1a1714', .5));

  // Capătul coridorului: perete luminat, un gol negru și silueta din el.
  const pale = new THREE.MeshStandardMaterial({ color: '#a9a79d', roughness: .8 });
  box(pale, 1.05, HEIGHT, .1, -1.2, HEIGHT / 2, END); box(pale, 1.05, HEIGHT, .1, 1.2, HEIGHT / 2, END);
  box(pale, 1.4, .5, .1, 0, HEIGHT - .25, END);
  box(new THREE.MeshBasicMaterial({ color: '#24231f' }), 1.5, HEIGHT, .05, 0, HEIGHT / 2, END - .9);
  const figure = hoodedFigure(); figure.position.set(0, 0, END + .1); scene.add(figure);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HEIGHT), trimMat);
  back.position.set(0, HEIGHT / 2, START); back.rotation.y = Math.PI; scene.add(back);

  const halo = haloTexture(), doors = PLANETS.map(p => buildDoor(p, halo));
  doors.forEach(d => scene.add(d.group));

  let blackout = 0;
  return {
    doors,
    aimTorch(x, z, angle) { floor.material.uniforms.torch.value.set(x, z, angle); },
    // Silueta dispare într-o pană scurtă de curent.
    vanish() { if (figure.visible && !blackout) { blackout = 1.3; return true; } return false; },
    update(dt, time, calm) {
      if (blackout > 0) { blackout = Math.max(0, blackout - dt); if (blackout < .7) figure.visible = false; }
      const n = Math.sin(time * 2.1) + Math.sin(time * 5.3) * .6 + Math.sin(time * 11.7) * .35;
      const tube = calm ? .5 : n > .9 ? .12 : .55 + n * .1, end = blackout > 0 ? .02 : 1;
      tubeMat.color.setScalar(tube * 1.6); tubeLight.intensity = tube * 5;
      endMat.color.setScalar(end * 2.6); endLight.intensity = end * 17;
    },
  };
}
