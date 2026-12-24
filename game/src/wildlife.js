// wildlife.js — the vale is inhabited: villagers stroll the roads between
// landmarks with the odd word of advice, deer graze the meadow and bolt
// if you sprint at them, birds cross the sky in loose flocks, and
// butterflies work the flower fields. All of it is cheap, seeded motion.

import { ROADS, mulberry32 } from './world.js';

const VILLAGER_LINES = [
  'Mind the switchbacks — trike crawls up there.',
  'Star-seeds glint along the old roads.',
  'The coast road is longer, but kinder.',
  'Five beacons, courier. We are counting on you.',
  'Dusk makes the lit ones sing, I swear it.',
  'Crystal Hollow hums when the wind is right.',
];
const VILLAGER_COLORS = ['#b6543a', '#3f7d74', '#8a4a6b', '#c98a3d', '#5a6e8c', '#7a5a8c'];

export function createWildlife() {
  const rng = mulberry32(424242);
  const villagers = [];
  for (let i = 0; i < 7; i++) {
    const road = ROADS[i % ROADS.length];
    const seg = Math.floor(rng() * (road.length - 1));
    villagers.push({
      road, seg, t: rng(), dir: rng() < 0.5 ? 1 : -1,
      speed: 52 + rng() * 34, color: VILLAGER_COLORS[i % VILLAGER_COLORS.length],
      line: VILLAGER_LINES[i % VILLAGER_LINES.length],
      phase: rng() * 6.28, x: 0, y: 0, talkUntil: 0,
    });
  }
  const deer = [];
  for (let i = 0; i < 8; i++) {
    const home = i < 5
      ? { x: 2420 + (rng() - 0.5) * 900, y: 1500 + (rng() - 0.5) * 600 }
      : { x: 900 + (rng() - 0.5) * 700, y: 1000 + (rng() - 0.5) * 600 };
    deer.push({
      ...home, homeX: home.x, homeY: home.y,
      angle: rng() * 6.28, state: 'graze', timer: rng() * 4, phase: rng() * 6.28,
    });
  }
  const birds = [];
  for (let i = 0; i < 14; i++) {
    birds.push({
      x: rng() * 4800, y: 200 + rng() * 1400,
      vx: 60 + rng() * 70, phase: rng() * 6.28, flock: Math.floor(i / 5),
    });
  }
  const butterflies = [];
  for (let i = 0; i < 16; i++) {
    butterflies.push({
      cx: 2420 + (rng() - 0.5) * 1100, cy: 1500 + (rng() - 0.5) * 760,
      r: 40 + rng() * 130, speed: 0.25 + rng() * 0.4,
      phase: rng() * 6.28, color: ['#ff8fb2', '#ffd166', '#c39bff', '#7bd3ea'][i % 4],
    });
  }
  return { villagers, deer, birds, butterflies };
}

export function updateWildlife(G, dt) {
  const w = G.wildlife;
  for (const v of w.villagers) {
    const [ax, ay] = v.road[v.seg];
    const [bx, by] = v.road[v.seg + 1];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    v.t += (v.speed * dt / len) * v.dir;
    if (v.t > 1 || v.t < 0) {
      v.seg += v.dir;
      if (v.seg >= v.road.length - 1) { v.seg = v.road.length - 2; v.dir = -1; v.t = 1; }
      else if (v.seg < 0) { v.seg = 0; v.dir = 1; v.t = 0; }
      else v.t = v.dir > 0 ? 0 : 1;
    }
    const [cx, cy] = v.road[v.seg];
    const [dx, dy] = v.road[v.seg + 1];
    v.x = cx + (dx - cx) * v.t + Math.sin(v.phase) * 26;
    v.y = cy + (dy - cy) * v.t + Math.cos(v.phase) * 18;
    v.phase += dt * 7;
    // A villager close by offers their line of advice.
    if (Math.hypot(v.x - G.player.x, v.y - G.player.y) < 130 && G.time > v.talkUntil + 14) {
      v.talkUntil = G.time + 3.4;
    }
  }
  for (const d of w.deer) {
    d.timer -= dt;
    const distPlayer = Math.hypot(d.x - G.player.x, d.y - G.player.y);
    if (distPlayer < 190 && (G.player.sprinting || G.player.mode === 'ride')) {
      d.state = 'flee';
      d.angle = Math.atan2(d.y - G.player.y, d.x - G.player.x);
      d.timer = 1.6;
    }
    if (d.state === 'flee') {
      d.x += Math.cos(d.angle) * 300 * dt;
      d.y += Math.sin(d.angle) * 300 * dt;
      d.phase += dt * 16;
      if (d.timer <= 0) { d.state = 'graze'; d.timer = 3 + Math.random() * 4; }
    } else if (d.timer <= 0) {
      d.state = d.state === 'graze' ? 'wander' : 'graze';
      d.timer = 2.5 + Math.random() * 4;
      d.angle = Math.atan2(d.homeY - d.y, d.homeX - d.x) + (Math.random() - 0.5) * 1.8;
    } else if (d.state === 'wander') {
      d.x += Math.cos(d.angle) * 58 * dt;
      d.y += Math.sin(d.angle) * 58 * dt;
      d.phase += dt * 7;
    }
  }
  for (const b of w.birds) {
    b.x += b.vx * dt;
    b.y += Math.sin(G.time * 0.7 + b.phase) * 14 * dt;
    if (b.x > 4950) { b.x = -150; b.y = 200 + Math.random() * 1500; }
  }
}

function drawVillager(ctx, G, v, sx, sy, s) {
  const bob = Math.abs(Math.sin(v.phase)) * 2.4 * s;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(38,34,52,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 2 * s, 13 * s, 5 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.scale(s, s);
  ctx.strokeStyle = '#4a3b5c';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  const swing = Math.sin(v.phase) * 8;
  ctx.beginPath(); ctx.moveTo(-2, -16); ctx.lineTo(-2 + swing, -1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(3, -16); ctx.lineTo(3 - swing, -1); ctx.stroke();
  ctx.fillStyle = v.color;
  ctx.beginPath();
  ctx.moveTo(-9, -14 - bob);
  ctx.quadraticCurveTo(-11, -30 - bob, -6, -34 - bob);
  ctx.lineTo(7, -34 - bob);
  ctx.quadraticCurveTo(11, -22 - bob, 9, -13 - bob);
  ctx.quadraticCurveTo(0, -9 - bob, -9, -14 - bob);
  ctx.fill();
  ctx.fillStyle = '#f2c49b';
  ctx.beginPath(); ctx.arc(0, -41 - bob, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e9c46a'; // straw hat
  ctx.beginPath(); ctx.ellipse(0, -46 - bob, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -47 - bob, 7, Math.PI, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (G.time < v.talkUntil) {
    ctx.font = `600 ${Math.max(13, 15 * s)}px Georgia, serif`;
    const width = ctx.measureText(v.line).width + 22;
    const bx = Math.max(8, Math.min(G.W - width - 8, sx - width / 2));
    const by = sy - 96 * s;
    ctx.fillStyle = 'rgba(255,250,238,0.94)';
    ctx.strokeStyle = 'rgba(92,70,50,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(bx, by, width, 30, 9); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx - 6, by + 29); ctx.lineTo(sx + 6, by + 29); ctx.lineTo(sx, by + 39);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3d2f4a';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(v.line, bx + width / 2, by + 16);
  }
}

function drawDeer(ctx, G, d, sx, sy, s) {
  const flip = Math.cos(d.angle) < 0 ? -1 : 1;
  const grazeDip = d.state === 'graze' ? Math.max(0, Math.sin(G.time * 0.8 + d.phase)) * 9 : 0;
  const hop = d.state === 'flee' ? Math.abs(Math.sin(d.phase)) * 7 : 0;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(38,34,52,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 2 * s, 24 * s, 7 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.scale(flip * s, s);
  ctx.translate(0, -hop);
  ctx.strokeStyle = '#8a5a3b';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  const legSwing = d.state === 'graze' ? 0 : Math.sin(d.phase) * 9;
  for (const [lx, ph] of [[-15, 0], [-9, Math.PI], [13, Math.PI], [19, 0]]) {
    ctx.beginPath();
    ctx.moveTo(lx, -18);
    ctx.lineTo(lx + Math.sin(d.phase + ph) * (d.state === 'graze' ? 0 : 7), 0);
    ctx.stroke();
  }
  void legSwing;
  ctx.fillStyle = '#b07a4a';
  ctx.beginPath(); ctx.ellipse(0, -26, 26, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c98d5a';
  ctx.beginPath(); ctx.ellipse(-2, -29, 22, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f6ead0'; // spots
  for (const [px, py] of [[-14, -30], [-4, -24], [6, -31], [12, -25]]) {
    ctx.beginPath(); ctx.arc(px, py, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  // neck + head + antlers
  ctx.strokeStyle = '#b07a4a';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(20, -30);
  ctx.lineTo(31, -44 + grazeDip);
  ctx.stroke();
  ctx.fillStyle = '#c98d5a';
  ctx.beginPath(); ctx.ellipse(35, -46 + grazeDip, 9, 6, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b2340';
  ctx.beginPath(); ctx.arc(38, -48 + grazeDip, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e8dcc0';
  ctx.lineWidth = 2.6;
  for (const off of [-3, 3]) {
    ctx.beginPath();
    ctx.moveTo(30 + off, -51 + grazeDip);
    ctx.quadraticCurveTo(26 + off, -64 + grazeDip, 20 + off, -70 + grazeDip);
    ctx.moveTo(27 + off, -60 + grazeDip);
    ctx.lineTo(33 + off, -66 + grazeDip);
    ctx.stroke();
  }
  ctx.fillStyle = '#f6ead0'; // tail
  ctx.beginPath(); ctx.arc(-26, -32, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Birds are drawn in screen space after the world (they fly over it);
// butterflies stay in the world layer near the flowers.
export function drawBirdsOverVale(ctx, G) {
  ctx.strokeStyle = 'rgba(43,35,64,0.75)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (const b of G.wildlife.birds) {
    const p = G.project(b.x, b.y, 230);
    if (p.x < -40 || p.x > G.W + 40 || p.y < 30 || p.y > G.H) continue;
    const flap = Math.sin(G.time * 9 + b.phase) * 7;
    const s = 0.8 + (b.flock % 3) * 0.22;
    ctx.beginPath();
    ctx.moveTo(p.x - 13 * s, p.y + flap * s);
    ctx.quadraticCurveTo(p.x - 4 * s, p.y - 4 * s, p.x, p.y);
    ctx.quadraticCurveTo(p.x + 4 * s, p.y - 4 * s, p.x + 13 * s, p.y + flap * s);
    ctx.stroke();
  }
}

export function drawButterflies(ctx, G) {
  for (const bf of G.wildlife.butterflies) {
    const a = G.time * bf.speed + bf.phase;
    const x = bf.cx + Math.cos(a) * bf.r;
    const y = bf.cy + Math.sin(a * 1.3) * bf.r * 0.55;
    const p = G.project(x, y, 26 + Math.sin(G.time * 2.4 + bf.phase) * 9);
    if (p.x < -20 || p.x > G.W + 20 || p.y < 0 || p.y > G.H + 20) continue;
    const flap = Math.abs(Math.sin(G.time * 13 + bf.phase)) * 6 + 1.5;
    ctx.fillStyle = bf.color;
    ctx.beginPath(); ctx.ellipse(p.x - flap * 0.6, p.y, flap, 4.4, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(p.x + flap * 0.6, p.y, flap, 4.4, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2b2340';
    ctx.fillRect(p.x - 1, p.y - 4, 2, 8);
  }
}

// Villagers and deer join the depth-sorted drawable list in render.js.
export function wildlifeDrawables(G) {
  const items = [];
  for (const v of G.wildlife.villagers) {
    items.push({ x: v.x, y: v.y, draw: (ctx, sx, sy, s) => drawVillager(ctx, G, v, sx, sy, s) });
  }
  for (const d of G.wildlife.deer) {
    items.push({ x: d.x, y: d.y, draw: (ctx, sx, sy, s) => drawDeer(ctx, G, d, sx, sy, s) });
  }
  return items;
}
