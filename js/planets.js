// Cele patru planete: culoarea ușii, partea coridorului (-1 stânga, 1 dreapta) și poziția.
export const PLANETS = [
  { id: 'marte', name: 'Marte', color: '#ff4a1c', side: -1, z: -6,
    bands: ['#5b1c0e', '#b5431f', '#d9683a', '#a63a1b', '#c9582e', '#6d2412'], rough: 1, playable: true,
    icon: `<svg viewBox="0 0 32 32"><path fill="#ff6a1a" d="M31 1 18 7l3-6-10 9C5 14 2 18 3 23.5c1 5 6 7.5 11 6.5 5-1 9-5 10-10l7-10-6 3.5Z"/><path fill="#ffd257" d="M26 6.5 16 13c-6 2-9 5-8 9s5 6 9 5 7-5 7-9Z"/><circle cx="12.5" cy="20.5" r="7.8" fill="#7a4a3c"/><circle cx="9.8" cy="18.3" r="2.2" fill="#4b2a23"/><circle cx="15.3" cy="22.8" r="1.9" fill="#4b2a23"/><circle cx="14.8" cy="16.5" r="1.1" fill="#4b2a23"/></svg>`,
    text: 'Furtuni de praf și stânci care se prăbușesc.' },
  { id: 'saturn', name: 'Saturn', color: '#ffb52e', side: 1, z: -12.5,
    bands: ['#8d6a35', '#d9b46c', '#f0d79c', '#c79a52', '#e6c581', '#9c7539'], ring: true, playable: true,
    icon: `<svg viewBox="0 0 32 32"><g transform="rotate(-22 16 16)" fill="none"><path d="M2 16a14 4.5 0 0 1 28 0" stroke="#cfe8ff" stroke-width="2.6"/><circle cx="16" cy="16" r="8.5" fill="#ffc861"/><path d="M8.5 13h15M7.8 18h16.4" stroke="#d9923a" stroke-width="1.8"/><path d="M2 16a14 4.5 0 0 0 28 0" stroke="#cfe8ff" stroke-width="2.6"/></g></svg>`,
    text: 'Inele de gheață care se sparg în jurul tău.' },
  { id: 'uranus', name: 'Uranus', color: '#3df0dc', side: -1, z: -19,
    bands: ['#4fa9b0', '#86dcdc', '#a9f0ea', '#8fe3e0', '#6cc7cb', '#468f9b'],
    text: 'Cristale de gheață și un vânt care nu se oprește.' },
  { id: 'neptun', name: 'Neptun', color: '#2a4dff', ink: '#ffffff', side: 1, z: -25.5,
    bands: ['#122a86', '#2a55d8', '#3f78f2', '#234bc4', '#4c8bff', '#142c8c'], rough: .35,
    text: 'Fulgere și furtuni în adâncul albastru.' },
];

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

// Desenează planeta pe un canvas 2D, cu centrul în (cx, cy) și raza r.
export function drawPlanet(ctx, p, cx, cy, r) {
  let seed = p.name.length * 7919 + p.z * -131;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ring = front => {
    if (!p.ring) return;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-.32);
    for (const [k, w, a] of [[1.45, .1, .5], [1.62, .16, .85], [1.84, .12, .6]]) {
      ctx.strokeStyle = `rgba(240,215,156,${a})`; ctx.lineWidth = r * w;
      ctx.save(); ctx.scale(1, .26); ctx.beginPath();
      ctx.arc(0, 0, r * k, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
      ctx.stroke(); ctx.restore();
    }
    ctx.restore();
  };
  ring(false);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-.32);
  const cols = p.bands.map(rgb), n = cols.length - 1;
  for (let y = -r; y < r; y++) {
    const t = Math.min(.999, Math.max(0, (y + r) / (2 * r) + Math.sin(y / r * 19) * .025)) * n;
    const i = t | 0, f = t - i;
    ctx.fillStyle = `rgb(${cols[i].map((c, k) => Math.round(c + (cols[i + 1][k] - c) * f))})`;
    ctx.fillRect(-r, y, 2 * r, 2);
  }
  for (let i = 0; i < 260 * (p.rough || 0); i++) {
    const s = r * (.02 + rnd() ** 3 * .3);
    ctx.fillStyle = rnd() < .6 ? 'rgba(20,6,4,.13)' : 'rgba(255,215,180,.08)';
    ctx.beginPath();
    ctx.ellipse((rnd() * 2 - 1) * r, (rnd() * 2 - 1) * r, s * 1.8, s * .7, rnd() * .6 - .3, 0, 7);
    ctx.fill();
  }
  ctx.rotate(.32);
  const g = ctx.createRadialGradient(-r * .45, -r * .45, r * .1, -r * .2, -r * .2, r * 1.3);
  g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(.4, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,.94)');
  ctx.fillStyle = g; ctx.fillRect(-r, -r, 2 * r, 2 * r);
  ctx.restore();
  ring(true);
}
