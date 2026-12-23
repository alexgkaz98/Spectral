import * as THREE from 'three';

// Copilul: pijama deschisă la culoare, păr ciufulit, ghiozdan și o lanternă mică.
// Cu „explorer”, are cască de astronaut în loc de lanternă și aleargă cu ambele mâini.
export function createChild({ explorer = false, cloth: suit = '#8fa0ad', pack: bagColor = '#8c2f28' } = {}) {
  const root = new THREE.Group();
  const mat = (color, roughness = .9) => new THREE.MeshStandardMaterial({ color, roughness });
  const cloth = mat(suit), skin = mat('#d9a98a'), hair = mat('#2a1a12'), pack = mat(bagColor), shoe = mat('#d8d2c4');
  const add = (parent, geo, m, x, y, z) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o;
  };
  const body = new THREE.Group(); root.add(body);
  add(body, new THREE.CylinderGeometry(.105, .165, .4, 20), cloth, 0, .6, 0);
  add(body, new THREE.SphereGeometry(.107, 20, 12), cloth, 0, .79, 0);
  add(body, new THREE.TorusGeometry(.075, .03, 10, 20), cloth, 0, .85, 0).rotation.x = Math.PI / 2;

  const bag = add(body, new THREE.CapsuleGeometry(.105, .13, 6, 16), pack, 0, .64, .15);
  bag.scale.z = .7;
  add(body, new THREE.CapsuleGeometry(.055, .06, 4, 12), pack, 0, .59, .225).rotation.z = Math.PI / 2;

  const head = new THREE.Group(); head.position.y = 1.0; body.add(head);
  add(head, new THREE.SphereGeometry(.15, 24, 18), skin, 0, 0, 0);
  for (const s of [-1, 1]) add(head, new THREE.SphereGeometry(.032, 10, 8), skin, s * .15, -.015, 0);
  for (const s of [-1, 1]) add(head, new THREE.SphereGeometry(.019, 10, 8), hair, s * .055, .0, -.142);
  const cap = add(head, new THREE.SphereGeometry(.166, 24, 16, 0, Math.PI * 2, 0, Math.PI * .58), hair, 0, .015, .018);
  cap.rotation.x = .42;
  for (let i = 0; i < 16; i++) {           // șuvițe ciufulite
    const a = i * 2.4, r = .03 + .1 * ((i * 7) % 16) / 16;
    const tuft = add(head, new THREE.ConeGeometry(.036, .095, 6), hair,
      Math.cos(a) * r, .165 - r * .5, Math.sin(a) * r + .03);
    tuft.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1);
  }

  const limb = (x, y, len, r, tip, tipR) => {
    const g = new THREE.Group(); g.position.set(x, y, 0); body.add(g);
    add(g, new THREE.CapsuleGeometry(r, len, 5, 12), cloth, 0, -len / 2, 0);
    const t = add(g, new THREE.SphereGeometry(tipR, 12, 10), tip, 0, -len - r * .8, 0);
    return { g, t };
  };
  const legs = [-1, 1].map(s => limb(s * .075, .43, .3, .058, shoe, .062));
  legs.forEach(l => { l.t.scale.set(1, .7, 1.6); l.t.position.z = -.035; });
  const arms = [-1, 1].map(s => limb(s * .15, .79, .25, .042, skin, .045));
  arms[0].g.rotation.z = -.2; arms[1].g.rotation.z = .2;

  const lit = new THREE.Group(); lit.visible = !explorer; root.add(lit);
  if (explorer) {
    const glass = add(head, new THREE.SphereGeometry(.245, 28, 20), new THREE.MeshStandardMaterial({ color: '#cfe6ff', transparent: true, opacity: .2, roughness: .08, metalness: .3, depthWrite: false }), 0, .02, 0);
    glass.renderOrder = 2;
    add(head, new THREE.TorusGeometry(.15, .032, 10, 24), shoe, 0, -.175, 0).rotation.x = Math.PI / 2;
  }

  // Lanterna din mâna dreaptă.
  const torch = add(arms[1].g, new THREE.CylinderGeometry(.028, .02, .13, 12), mat('#3a3a3a', .4), 0, -.32, -.04);
  add(torch, new THREE.CircleGeometry(.026, 14), new THREE.MeshBasicMaterial({ color: '#fff1cf' }), 0, .067, 0).rotation.x = -Math.PI / 2;

  torch.visible = !explorer;
  const beam = new THREE.SpotLight('#ffe6b8', 9, 13, .46, .85, 1.7);
  beam.position.set(.18, .75, -.25); beam.target.position.set(0, .35, -5);
  lit.add(beam, beam.target);

  // O lumină slabă din spate, ca să se vadă copilul și pereții de lângă el.
  const fill = new THREE.PointLight('#b9c6dc', 3.2, 7, 1.5);
  fill.position.set(-.35, 1.9, 1.7); lit.add(fill);

  let phase = 0, amount = 0;
  return {
    root,
    // Întoarce true în momentul în care un picior atinge podeaua.
    update(dt, time, speed, pose) {
      if (pose) {            // alergare sau săritură, pentru niveluri
        const step = Math.floor(phase / Math.PI), air = pose === 'air';
        phase += dt * (air ? 3 : Math.min(19, speed * 1.5)); amount += ((air ? 1 : 0) - amount) * Math.min(1, dt * 12);
        const s = Math.sin(phase), mix = (a, b) => a + (b - a) * amount;
        legs[0].g.rotation.x = mix(s * 1.05 + .15, .95); legs[1].g.rotation.x = mix(-s * 1.05 + .15, -.75);
        arms[0].g.rotation.x = mix(-s * 1.1 + .3, 2.3); arms[1].g.rotation.x = mix(s * 1.1 + .3, 2.0);
        arms[0].g.rotation.z = mix(-.25, -.8); arms[1].g.rotation.z = mix(.25, .8);
        body.position.y = Math.abs(Math.cos(phase)) * .07 * (1 - amount); body.rotation.x = mix(-.24, -.08); body.rotation.y = s * .1 * (1 - amount);
        head.rotation.x = .16; return Math.floor(phase / Math.PI) !== step;
      }
      amount += ((speed > .05 ? 1 : 0) - amount) * Math.min(1, dt * 9);
      const before = Math.floor(phase / Math.PI);
      phase += dt * speed * 3.7;
      const s = Math.sin(phase) * amount;
      legs[0].g.rotation.x = s * .62; legs[1].g.rotation.x = -s * .62;
      arms[0].g.rotation.x = -s * .5;
      arms[1].g.rotation.x = 1.15 + s * .1;
      torch.rotation.x = -.1;
      body.position.y = Math.abs(Math.cos(phase)) * .022 * amount - .012 * amount;
      body.scale.y = 1 + Math.sin(time * 1.9) * .006;
      head.rotation.y = Math.sin(time * .7) * .12 * (1 - amount);
      head.rotation.z = s * .03;
      return Math.floor(phase / Math.PI) !== before;
    },
  };
}
