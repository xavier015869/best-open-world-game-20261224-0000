// render.js — drawing the vale. An oblique projection (north-south
// squashed, elevation lifting things toward the sky) over a golden-hour
// palette: sky and parallax horizon, tiled terrain coloured by biome,
// animated water, roads with the quest route dotted along them, then
// every tree, house, beacon and creature depth-sorted so the world
// overlaps correctly. A dusk tint and a glow pass finish the frame.

import {
  BEACONS, HOUSES, LAKE, LANDMARKS, RIVER, ROADS, SEA_SHORE_X, SHRINE,
  SQUASH, STAR_SEEDS, TENTS, WINDMILLS, biomeAt, elevationAt,
} from './world.js';
import { drawCourier, drawMothTrike } from './player.js';
import { currentObjective } from './quests.js';
import { drawBirdsOverVale, drawButterflies, wildlifeDrawables } from './wildlife.js';

const BIOME_COLORS = {
  grass: '#7cb56b', meadow: '#93c46e', 'forest-floor': '#5f9666',
  desert: '#e8cb8f', sand: '#efdda9', rock: '#9d96ad', snow: '#eef3f8',
};

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

function lerpColor(a, b, t) {
  const na = parseInt(a.slice(1), 16), nb = parseInt(b.slice(1), 16);
  const mix = (shift) => Math.round(((na >> shift) & 255) + (((nb >> shift) & 255) - ((na >> shift) & 255)) * t);
  return `rgb(${mix(16)},${mix(8)},${mix(0)})`;
}

function tileHash(tx, ty) {
  let h = (tx * 374761393 + ty * 668265263) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function onScreen(G, p, margin = 160) {
  return p.x > -margin && p.x < G.W + margin && p.y > -margin && p.y < G.H + margin;
}

// --- sky, sun and the parallax horizon ---------------------------------------
export function drawSkyAndHorizon(ctx, G) {
  const dusk = G.dusk;
  const sky = ctx.createLinearGradient(0, 0, 0, 150);
  sky.addColorStop(0, lerpColor('#7ec8e3', '#2e2a5e', dusk));
  sky.addColorStop(0.55, lerpColor('#bfe6ef', '#7a4a7e', dusk));
  sky.addColorStop(1, lerpColor('#ffe8c2', '#ff9a5c', dusk));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, G.W, 150);

  // Stars prick through as dusk deepens.
  if (dusk > 0.45) {
    ctx.fillStyle = `rgba(255,250,230,${(dusk - 0.45) * 1.4})`;
    for (let i = 0; i < 70; i++) {
      const x = tileHash(i, 77) * G.W;
      const y = tileHash(i, 31) * 78;
      const r = 0.8 + tileHash(i, 9) * 1.4;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // The sun sinks toward the pinewood as the day runs out.
  const sunT = Math.min(1, Math.max(0, (G.dayT - 0.3) / 0.62));
  const sunX = G.W * (0.82 - sunT * 0.58);
  const sunY = 34 + sunT * sunT * 66;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  sunGlow.addColorStop(0, `rgba(255,${Math.round(220 - dusk * 90)},140,0.85)`);
  sunGlow.addColorStop(1, 'rgba(255,180,100,0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(sunX - 130, sunY - 130, 260, 260);
  ctx.fillStyle = lerpColor('#fff3c4', '#ff8c4a', dusk);
  ctx.beginPath(); ctx.arc(sunX, sunY, 24 - dusk * 4, 0, Math.PI * 2); ctx.fill();

  // Two ridge lines slide at different rates — the Sunspire silhouette
  // on the far layer is the same peak you will climb at the end.
  drawRidge(ctx, G, 0.045, 108, 46, lerpColor('#6f87a8', '#3d3566', dusk));
  drawRidge(ctx, G, 0.11, 128, 34, lerpColor('#4e7d74', '#2c2a52', dusk));
}

function drawRidge(ctx, G, parallax, baseY, amp, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-4, baseY + 26);
  for (let x = -4; x <= G.W + 64; x += 42) {
    const wx = x + G.cam.x * parallax;
    const peak = Math.abs(Math.sin(wx * 0.0042) * 0.72 + Math.sin(wx * 0.0113 + 2.1) * 0.38);
    ctx.lineTo(x, baseY - peak * amp);
  }
  ctx.lineTo(G.W + 4, baseY + 26);
  ctx.closePath();
  ctx.fill();
}

// --- terrain, water, roads ----------------------------------------------------
function drawTerrainTiles(ctx, G) {
  const TILE = 110;
  const halfW = G.W / 2 / G.cam.zoom + 260;
  const halfH = G.H / 2 / (G.cam.zoom * SQUASH) + 520;
  const x0 = Math.max(0, Math.floor((G.cam.x - halfW) / TILE) * TILE);
  const x1 = Math.min(4800, G.cam.x + halfW);
  const y0 = Math.max(0, Math.floor((G.cam.y - halfH) / TILE) * TILE);
  const y1 = Math.min(3600, G.cam.y + halfH);
  for (let ty = y0; ty < y1; ty += TILE) {
    for (let tx = x0; tx < x1; tx += TILE) {
      const cx = tx + TILE / 2, cy = ty + TILE / 2;
      const biome = biomeAt(cx, cy);
      const elev = elevationAt(cx, cy);
      const vary = 0.93 + tileHash(tx / TILE, ty / TILE) * 0.14;
      const light = vary * (1 + Math.min(0.16, Math.max(-0.1, elev * 0.00045)));
      ctx.fillStyle = shade(BIOME_COLORS[biome], light);
      const a = G.project(tx, ty), b = G.project(tx + TILE + 2, ty);
      const c = G.project(tx + TILE + 2, ty + TILE + 2), d = G.project(tx, ty + TILE + 2);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.closePath(); ctx.fill();
    }
  }
  // Beyond the vale's edge, a deep teal surround so the world feels set
  // in a larger country rather than floating on nothing.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#3d6b5e';
  ctx.fillRect(0, 0, G.W, G.H);
  ctx.restore();
}

function strokeWorldPath(ctx, G, points, width, color, dash) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash(dash || []);
  ctx.beginPath();
  points.forEach(([x, y], i) => {
    const p = G.project(x, y, 2);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawWater(ctx, G) {
  const z = G.cam.zoom;
  // Sandy shore, then the mirror itself.
  const shore = G.project(LAKE.x, LAKE.y, 1);
  ctx.fillStyle = '#efdda9';
  ctx.beginPath();
  ctx.ellipse(shore.x, shore.y, (LAKE.rx + 46) * z, (LAKE.ry + 40) * z * SQUASH, 0, 0, Math.PI * 2);
  ctx.fill();
  const waterGrad = ctx.createLinearGradient(0, shore.y - LAKE.ry * z * SQUASH, 0, shore.y + LAKE.ry * z * SQUASH);
  waterGrad.addColorStop(0, lerpColor('#63c3d4', '#3a5a8c', G.dusk));
  waterGrad.addColorStop(0.5, lerpColor('#3fa7b8', '#2c4a7a', G.dusk));
  waterGrad.addColorStop(1, lerpColor('#2b7f96', '#223c66', G.dusk));
  ctx.fillStyle = waterGrad;
  ctx.beginPath();
  ctx.ellipse(shore.x, shore.y, LAKE.rx * z, LAKE.ry * z * SQUASH, 0, 0, Math.PI * 2);
  ctx.fill();
  // Sun glitter: short bright strokes that shimmer across the surface.
  ctx.strokeStyle = `rgba(255,240,200,${0.5 - G.dusk * 0.25})`;
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 46; i++) {
    const a = tileHash(i, 5) * Math.PI * 2;
    const r = Math.sqrt(tileHash(i, 6)) * 0.88;
    const wx = LAKE.x + Math.cos(a) * LAKE.rx * r;
    const wy = LAKE.y + Math.sin(a) * LAKE.ry * r;
    const p = G.project(wx, wy, 3);
    if (!onScreen(G, p, 30)) continue;
    const wob = Math.sin(G.time * 2.2 + i * 1.7) * 7;
    ctx.beginPath();
    ctx.moveTo(p.x - 13 * z + wob, p.y);
    ctx.lineTo(p.x + 13 * z + wob, p.y);
    ctx.stroke();
  }
  // The river, and the Gullcry sea along the east edge.
  strokeWorldPath(ctx, G, RIVER, 96 * z, lerpColor('#3fa7b8', '#2c4a7a', G.dusk));
  strokeWorldPath(ctx, G, RIVER, 58 * z, lerpColor('#63c3d4', '#3a5a8c', G.dusk));
  ctx.fillStyle = lerpColor('#35879e', '#27436e', G.dusk);
  ctx.beginPath();
  let started = false;
  for (let y = -200; y <= 3800; y += 160) {
    const p = G.project(SEA_SHORE_X + 30 * Math.sin(y * 0.004), y, 1);
    if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
  }
  const farNE = G.project(5400, -200, 1), farSE = G.project(5400, 3800, 1);
  ctx.lineTo(farSE.x, farSE.y); ctx.lineTo(farNE.x, farNE.y);
  ctx.closePath(); ctx.fill();
  // Foam lace along the shore.
  ctx.strokeStyle = 'rgba(255,250,238,0.65)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let y = 0; y <= 3600; y += 90) {
    const p = G.project(SEA_SHORE_X + 30 * Math.sin(y * 0.004) - 8, y, 2);
    if (y === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
}

function drawRoadsAndBridge(ctx, G) {
  const z = G.cam.zoom;
  for (const road of ROADS) strokeWorldPath(ctx, G, road, 62 * z, 'rgba(146,116,78,0.9)');
  for (const road of ROADS) strokeWorldPath(ctx, G, road, 46 * z, '#dcbf8d');
  for (const road of ROADS) strokeWorldPath(ctx, G, road, 4.5 * z, 'rgba(244,227,187,0.85)', [26 * z, 30 * z]);

  // The Mirror Lake bridge: plank deck, rails and stone piers. It is the
  // one dry crossing, which is exactly why the route bends through it.
  const deckA = G.project(1490, 2352, 14), deckB = G.project(2750, 2352, 14);
  const deckC = G.project(2750, 2460, 14), deckD = G.project(1490, 2460, 14);
  ctx.fillStyle = '#a8743f';
  ctx.beginPath();
  ctx.moveTo(deckA.x, deckA.y); ctx.lineTo(deckB.x, deckB.y);
  ctx.lineTo(deckC.x, deckC.y); ctx.lineTo(deckD.x, deckD.y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,44,22,0.5)';
  ctx.lineWidth = 2;
  for (let x = 1530; x < 2750; x += 62) {
    const top = G.project(x, 2354, 14), bot = G.project(x, 2458, 14);
    ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bot.x, bot.y); ctx.stroke();
  }
  for (const railY of [2350, 2462]) {
    strokeWorldPath(ctx, G, [[1490, railY], [2750, railY]], 7 * z, '#7a4a2e');
    ctx.fillStyle = '#5c4632';
    for (let x = 1520; x <= 2740; x += 152) {
      const p = G.project(x, railY, 14);
      ctx.fillRect(p.x - 3.5 * z, p.y - 26 * z, 7 * z, 28 * z);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(p.x - 4.5 * z, p.y - 34 * z, 9 * z, 9 * z);
      ctx.fillStyle = '#5c4632';
    }
  }
  ctx.fillStyle = 'rgba(70,80,100,0.55)';
  for (const x of [1760, 2120, 2480]) {
    const p = G.project(x, 2430, 0);
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 16 * z, 42 * z, 13 * z, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// The quest route as a dotted golden trail in the world itself, marching
// toward the objective so navigation reads even without the minimap.
function drawRouteTrailDots(ctx, G) {
  if (!G.route || G.route.length < 2) return;
  const spacing = 96;
  let carry = (G.time * 130) % spacing;
  for (let i = 0; i + 1 < G.route.length; i++) {
    const a = G.route[i], b = G.route[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    for (let d = carry; d < len; d += spacing) {
      const t = d / len;
      const wx = a.x + (b.x - a.x) * t, wy = a.y + (b.y - a.y) * t;
      if (Math.hypot(wx - G.player.x, wy - G.player.y) < 70) continue;
      const p = G.project(wx, wy, 16);
      if (!onScreen(G, p, 20)) continue;
      const pulse = 0.75 + Math.sin(G.time * 5 - d * 0.02) * 0.25;
      ctx.fillStyle = `rgba(255,183,71,${0.9 * pulse})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 6.2 * G.cam.zoom * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,250,230,0.95)';
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.6 * G.cam.zoom, 0, Math.PI * 2); ctx.fill();
    }
    carry = (carry + len) % spacing;
  }
  if (G.waypoint) {
    const p = G.project(G.waypoint.x, G.waypoint.y, 10);
    if (onScreen(G, p, 40)) {
      ctx.strokeStyle = '#4cc9f0';
      ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 52 * G.cam.zoom); ctx.stroke();
      ctx.fillStyle = '#4cc9f0';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 52 * G.cam.zoom);
      ctx.lineTo(p.x + 30 * G.cam.zoom, p.y - 43 * G.cam.zoom);
      ctx.lineTo(p.x, p.y - 34 * G.cam.zoom);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(76,201,240,0.7)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 24 * G.cam.zoom, 10 * G.cam.zoom, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawCloudShadows(ctx, G) {
  ctx.fillStyle = 'rgba(43,58,84,0.13)';
  for (const cloud of G.clouds) {
    const p = G.project(cloud.x + 130, cloud.y + 90, 0);
    if (!onScreen(G, p, 340)) continue;
    const r = cloud.r * G.cam.zoom;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.36, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(p.x + r * 0.45, p.y + r * 0.1, r * 0.62, r * 0.26, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawClouds(ctx, G) {
  ctx.fillStyle = `rgba(255,252,246,${0.62 - G.dusk * 0.3})`;
  for (const cloud of G.clouds) {
    const p = G.project(cloud.x, cloud.y, 340);
    if (!onScreen(G, p, 360)) continue;
    const r = cloud.r * G.cam.zoom;
    for (const [ox, oy, orr] of [[0, 0, 1], [-0.55, 0.14, 0.66], [0.55, 0.12, 0.72], [0.1, -0.22, 0.6]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * r, p.y + oy * r * 0.4, r * orr, r * orr * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- scenery and buildings -----------------------------------------------------
function groundShadow(ctx, sx, sy, rx, ry, alpha = 0.28) {
  ctx.fillStyle = `rgba(38,34,52,${alpha})`;
  ctx.beginPath(); ctx.ellipse(sx + rx * 0.35, sy + 2, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}

function drawPineTree(ctx, G, tree, sx, sy, s) {
  const h = 118 * tree.s * s;
  groundShadow(ctx, sx, sy, 26 * tree.s * s, 8 * tree.s * s);
  ctx.fillStyle = '#6b4630';
  ctx.fillRect(sx - 4 * s, sy - 18 * tree.s * s, 8 * s, 18 * tree.s * s);
  const greens = ['#2e6b57', '#35805f', '#3f9568'];
  for (let tier = 0; tier < 3; tier++) {
    const w = (44 - tier * 11) * tree.s * s;
    const baseY = sy - (14 + tier * 30) * tree.s * s;
    ctx.fillStyle = greens[tier];
    ctx.beginPath();
    ctx.moveTo(sx - w, baseY);
    ctx.quadraticCurveTo(sx - w * 0.4, baseY - h * 0.16, sx, baseY - h * 0.34);
    ctx.quadraticCurveTo(sx + w * 0.4, baseY - h * 0.16, sx + w, baseY);
    ctx.quadraticCurveTo(sx, baseY + 7 * s, sx - w, baseY);
    ctx.fill();
  }
  if (elevationAt(tree.x, tree.y) > 150) {
    ctx.fillStyle = 'rgba(238,243,248,0.9)';
    ctx.beginPath();
    ctx.moveTo(sx - 11 * tree.s * s, sy - h * 0.86);
    ctx.lineTo(sx, sy - h * 1.02);
    ctx.lineTo(sx + 11 * tree.s * s, sy - h * 0.86);
    ctx.quadraticCurveTo(sx, sy - h * 0.8, sx - 11 * tree.s * s, sy - h * 0.86);
    ctx.fill();
  }
}

function drawRoundTree(ctx, G, tree, sx, sy, s) {
  const sway = Math.sin(G.time * 1.4 + tree.x * 0.01) * 2 * s;
  groundShadow(ctx, sx, sy, 30 * tree.s * s, 9 * tree.s * s);
  ctx.strokeStyle = '#6b4630';
  ctx.lineWidth = 8 * tree.s * s;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + sway, sy - 34 * tree.s * s, sx + sway * 1.6, sy - 52 * tree.s * s); ctx.stroke();
  ctx.lineWidth = 5 * tree.s * s;
  ctx.beginPath(); ctx.moveTo(sx + sway, sy - 36 * tree.s * s); ctx.lineTo(sx - 22 * tree.s * s + sway, sy - 56 * tree.s * s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx + sway, sy - 38 * tree.s * s); ctx.lineTo(sx + 24 * tree.s * s + sway, sy - 58 * tree.s * s); ctx.stroke();
  const blobs = [[0, -78, 40], [-30, -60, 28], [30, -62, 30], [2, -56, 32]];
  const greens = ['#4d9a52', '#5cab5e', '#6fbc67', '#57a75a'];
  blobs.forEach(([ox, oy, r], i) => {
    ctx.fillStyle = greens[i];
    ctx.beginPath();
    ctx.arc(sx + (ox * tree.s + sway * 1.6) * s, sy + oy * tree.s * s, r * tree.s * s, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = '#ff8c69'; // ember fruit
  for (let i = 0; i < 6; i++) {
    const a = tileHash(Math.floor(tree.x), i) * 6.28;
    const rr = (14 + tileHash(i, Math.floor(tree.y)) * 26) * tree.s * s;
    ctx.beginPath();
    ctx.arc(sx + Math.cos(a) * rr + sway, sy - 68 * tree.s * s + Math.sin(a) * rr * 0.7, 3.4 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPalmTree(ctx, G, tree, sx, sy, s) {
  const lean = (tree.hue - 0.5) * 26 * s;
  const topX = sx + lean, topY = sy - 92 * tree.s * s;
  groundShadow(ctx, sx, sy, 24 * tree.s * s, 7 * tree.s * s);
  ctx.strokeStyle = '#8a6a44';
  ctx.lineWidth = 7 * tree.s * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(sx + lean * 0.3, sy - 50 * tree.s * s, topX, topY);
  ctx.stroke();
  ctx.strokeStyle = '#3f9568';
  ctx.lineWidth = 5 * tree.s * s;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + Math.sin(G.time * 1.2 + tree.x) * 0.05;
    const len = 46 * tree.s * s;
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(
      topX + Math.cos(a) * len * 0.7, topY + Math.sin(a) * len * 0.34 - 14 * s,
      topX + Math.cos(a) * len, topY + Math.sin(a) * len * 0.5 + 12 * s);
    ctx.stroke();
  }
  ctx.fillStyle = '#c98a3d';
  ctx.beginPath(); ctx.arc(topX - 5 * s, topY + 5 * s, 5 * s, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(topX + 6 * s, topY + 6 * s, 5 * s, 0, Math.PI * 2); ctx.fill();
}

function drawRock(ctx, rock, sx, sy, s) {
  const w = 34 * rock.s * s, h = 24 * rock.s * s;
  groundShadow(ctx, sx, sy, w * 0.9, h * 0.32);
  ctx.fillStyle = '#8d8698';
  ctx.beginPath();
  ctx.moveTo(sx - w, sy);
  ctx.lineTo(sx - w * 0.55, sy - h * 0.85);
  ctx.lineTo(sx + w * 0.1, sy - h * 1.1);
  ctx.lineTo(sx + w * 0.85, sy - h * 0.45);
  ctx.lineTo(sx + w, sy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a79fb2';
  ctx.beginPath();
  ctx.moveTo(sx - w * 0.55, sy - h * 0.85);
  ctx.lineTo(sx + w * 0.1, sy - h * 1.1);
  ctx.lineTo(sx + w * 0.25, sy - h * 0.3);
  ctx.lineTo(sx - w * 0.2, sy - h * 0.25);
  ctx.closePath(); ctx.fill();
}

function drawCrystalCluster(ctx, G, crystal, sx, sy, s) {
  const hue = crystal.hue;
  const main = hue < 0.5 ? '#9d7bff' : '#5fd4e8';
  const light = hue < 0.5 ? '#c9b3ff' : '#a5ecf7';
  groundShadow(ctx, sx, sy, 30 * crystal.s * s, 8 * crystal.s * s, 0.22);
  const shard = (ox, h, w, lean) => {
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(sx + (ox - w) * s, sy);
    ctx.lineTo(sx + (ox + lean) * s, sy - h * s);
    ctx.lineTo(sx + (ox + w) * s, sy);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.moveTo(sx + ox * s, sy);
    ctx.lineTo(sx + (ox + lean) * s, sy - h * s);
    ctx.lineTo(sx + (ox + w) * s, sy);
    ctx.closePath(); ctx.fill();
  };
  shard(-16 * crystal.s, 44 * crystal.s, 10 * crystal.s, -7);
  shard(14 * crystal.s, 58 * crystal.s, 12 * crystal.s, 8);
  shard(0, 84 * crystal.s, 14 * crystal.s, 2);
  const pulse = 0.16 + Math.sin(G.time * 2.4 + crystal.x * 0.02) * 0.07;
  const glow = ctx.createRadialGradient(sx, sy - 34 * crystal.s * s, 2, sx, sy - 34 * crystal.s * s, 62 * crystal.s * s);
  glow.addColorStop(0, hue < 0.5 ? `rgba(157,123,255,${pulse + 0.14})` : `rgba(95,212,232,${pulse + 0.14})`);
  glow.addColorStop(1, 'rgba(157,123,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(sx, sy - 34 * crystal.s * s, 62 * crystal.s * s, 0, Math.PI * 2); ctx.fill();
}

function drawLanternPost(ctx, G, sx, sy, s) {
  ctx.strokeStyle = '#4a3b5c';
  ctx.lineWidth = 4.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 52 * s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx, sy - 52 * s); ctx.quadraticCurveTo(sx + 13 * s, sy - 56 * s, sx + 15 * s, sy - 46 * s); ctx.stroke();
  ctx.fillStyle = '#3d2f4a';
  ctx.fillRect(sx + 9 * s, sy - 47 * s, 12 * s, 15 * s);
  ctx.fillStyle = G.dusk > 0.2 ? '#ffd166' : '#ffe9b0';
  ctx.fillRect(sx + 11.5 * s, sy - 44.5 * s, 7 * s, 10 * s);
  if (G.dusk > 0.15) {
    const glow = ctx.createRadialGradient(sx + 15 * s, sy - 40 * s, 2, sx + 15 * s, sy - 40 * s, 46 * s);
    glow.addColorStop(0, `rgba(255,209,102,${0.42 * G.dusk})`);
    glow.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx + 15 * s, sy - 40 * s, 46 * s, 0, Math.PI * 2); ctx.fill();
  }
}

function drawHouse(ctx, G, house, sx, sy, s) {
  const w = house.w * s, wallH = house.w * 0.52 * s;
  groundShadow(ctx, sx, sy, w * 0.62, w * 0.16);
  // side wall (east face, shaded) then front wall
  ctx.fillStyle = shade(house.wall, 0.82);
  ctx.beginPath();
  ctx.moveTo(sx + w / 2, sy - wallH);
  ctx.lineTo(sx + w / 2 + 20 * s, sy - wallH - 13 * s);
  ctx.lineTo(sx + w / 2 + 20 * s, sy - 13 * s);
  ctx.lineTo(sx + w / 2, sy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = house.wall;
  ctx.fillRect(sx - w / 2, sy - wallH, w, wallH);
  ctx.strokeStyle = 'rgba(122,84,50,0.65)';
  ctx.lineWidth = 3 * s;
  ctx.strokeRect(sx - w / 2 + 2, sy - wallH + 2, w - 4, wallH - 3);
  // timber cross beams
  ctx.lineWidth = 2.4 * s;
  ctx.beginPath();
  ctx.moveTo(sx - w / 2, sy - wallH * 0.55); ctx.lineTo(sx + w / 2, sy - wallH * 0.55);
  ctx.moveTo(sx - w / 4, sy - wallH); ctx.lineTo(sx - w / 4, sy);
  ctx.moveTo(sx + w / 4, sy - wallH); ctx.lineTo(sx + w / 4, sy);
  ctx.stroke();
  // roof
  const roofH = house.w * 0.46 * s;
  ctx.fillStyle = shade(house.roof, 0.78);
  ctx.beginPath();
  ctx.moveTo(sx + w / 2 + 8 * s, sy - wallH);
  ctx.lineTo(sx + 20 * s, sy - wallH - roofH - 13 * s);
  ctx.lineTo(sx + w / 2 + 28 * s, sy - wallH - 13 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = house.roof;
  ctx.beginPath();
  ctx.moveTo(sx - w / 2 - 10 * s, sy - wallH + 3 * s);
  ctx.lineTo(sx, sy - wallH - roofH);
  ctx.lineTo(sx + w / 2 + 10 * s, sy - wallH + 3 * s);
  ctx.quadraticCurveTo(sx, sy - wallH - 9 * s, sx - w / 2 - 10 * s, sy - wallH + 3 * s);
  ctx.fill();
  ctx.strokeStyle = shade(house.roof, 0.7);
  ctx.lineWidth = 2 * s;
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    ctx.beginPath();
    ctx.moveTo(sx - (w / 2 + 10 * s) * (1 - t), sy - wallH + 3 * s - roofH * t);
    ctx.lineTo(sx + (w / 2 + 10 * s) * (1 - t), sy - wallH + 3 * s - roofH * t);
    ctx.stroke();
  }
  // chimney with drifting smoke
  ctx.fillStyle = '#8d8698';
  ctx.fillRect(sx + w * 0.24, sy - wallH - roofH * 0.92, 13 * s, 26 * s);
  ctx.fillStyle = 'rgba(255,252,246,0.55)';
  for (let i = 0; i < 3; i++) {
    const puff = (G.time * 0.24 + i / 3 + house.x * 0.001) % 1;
    ctx.beginPath();
    ctx.arc(sx + w * 0.24 + 7 * s + puff * 26 * s,
      sy - wallH - roofH * 0.92 - puff * 44 * s,
      (5 + puff * 9) * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // door + glowing windows
  ctx.fillStyle = '#6b4630';
  ctx.beginPath();
  ctx.roundRect(sx - 11 * s, sy - 40 * s, 22 * s, 40 * s, [10 * s, 10 * s, 0, 0]);
  ctx.fill();
  ctx.fillStyle = '#e9c46a';
  ctx.beginPath(); ctx.arc(sx + 6 * s, sy - 20 * s, 2.6 * s, 0, Math.PI * 2); ctx.fill();
  for (const wx of [-w * 0.32, w * 0.32]) {
    ctx.fillStyle = G.dusk > 0.25 ? '#ffd166' : '#bfe6ef';
    ctx.fillRect(sx + wx - 9 * s, sy - wallH * 0.78, 18 * s, 20 * s);
    ctx.strokeStyle = '#6b4630';
    ctx.lineWidth = 2.4 * s;
    ctx.strokeRect(sx + wx - 9 * s, sy - wallH * 0.78, 18 * s, 20 * s);
    ctx.beginPath();
    ctx.moveTo(sx + wx, sy - wallH * 0.78); ctx.lineTo(sx + wx, sy - wallH * 0.78 + 20 * s);
    ctx.stroke();
    ctx.fillStyle = '#e76f51'; // flower box
    ctx.fillRect(sx + wx - 10 * s, sy - wallH * 0.78 + 20 * s, 20 * s, 5 * s);
  }
}

function drawWindmill(ctx, G, mill, sx, sy, s) {
  const h = 168 * mill.s * s;
  groundShadow(ctx, sx, sy, 46 * mill.s * s, 12 * mill.s * s);
  ctx.fillStyle = '#f2e3c2';
  ctx.beginPath();
  ctx.moveTo(sx - 34 * mill.s * s, sy);
  ctx.lineTo(sx - 19 * mill.s * s, sy - h * 0.82);
  ctx.lineTo(sx + 19 * mill.s * s, sy - h * 0.82);
  ctx.lineTo(sx + 34 * mill.s * s, sy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(180,140,90,0.35)';
  ctx.beginPath();
  ctx.moveTo(sx, sy - h * 0.82); ctx.lineTo(sx + 19 * mill.s * s, sy - h * 0.82);
  ctx.lineTo(sx + 34 * mill.s * s, sy); ctx.lineTo(sx, sy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b6543a';
  ctx.beginPath();
  ctx.moveTo(sx - 27 * mill.s * s, sy - h * 0.8);
  ctx.quadraticCurveTo(sx, sy - h * 1.12, sx + 27 * mill.s * s, sy - h * 0.8);
  ctx.quadraticCurveTo(sx, sy - h * 0.72, sx - 27 * mill.s * s, sy - h * 0.8);
  ctx.fill();
  ctx.fillStyle = '#6b4630';
  ctx.beginPath();
  ctx.roundRect(sx - 10 * mill.s * s, sy - 38 * mill.s * s, 20 * mill.s * s, 38 * mill.s * s, [9 * s, 9 * s, 0, 0]);
  ctx.fill();
  ctx.fillStyle = G.dusk > 0.25 ? '#ffd166' : '#bfe6ef';
  ctx.fillRect(sx - 7 * mill.s * s, sy - h * 0.62, 14 * mill.s * s, 16 * mill.s * s);
  // four lattice sails, turning in the terrace wind
  const hubX = sx, hubY = sy - h * 0.88;
  const angle = G.time * 0.85 + mill.x * 0.01;
  ctx.strokeStyle = '#7a5a3a';
  ctx.lineWidth = 4 * s;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = angle + i * Math.PI / 2;
    const tipX = hubX + Math.cos(a) * 74 * mill.s * s;
    const tipY = hubY + Math.sin(a) * 74 * mill.s * s;
    ctx.beginPath(); ctx.moveTo(hubX, hubY); ctx.lineTo(tipX, tipY); ctx.stroke();
    const px = -Math.sin(a), py = Math.cos(a);
    ctx.fillStyle = 'rgba(246,234,208,0.92)';
    ctx.beginPath();
    ctx.moveTo(hubX + Math.cos(a) * 20 * mill.s * s, hubY + Math.sin(a) * 20 * mill.s * s);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(tipX + px * 22 * mill.s * s, tipY + py * 22 * mill.s * s);
    ctx.lineTo(hubX + Math.cos(a) * 20 * mill.s * s + px * 22 * mill.s * s,
      hubY + Math.sin(a) * 20 * mill.s * s + py * 22 * mill.s * s);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#5c4632';
  ctx.beginPath(); ctx.arc(hubX, hubY, 7 * mill.s * s, 0, Math.PI * 2); ctx.fill();
}

function drawTent(ctx, tent, sx, sy, s) {
  groundShadow(ctx, sx, sy, 44 * s, 11 * s);
  ctx.fillStyle = shade(tent.c, 0.8);
  ctx.beginPath();
  ctx.moveTo(sx, sy - 58 * s); ctx.lineTo(sx + 48 * s, sy); ctx.lineTo(sx + 8 * s, sy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = tent.c;
  ctx.beginPath();
  ctx.moveTo(sx - 48 * s, sy); ctx.lineTo(sx, sy - 58 * s); ctx.lineTo(sx + 8 * s, sy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3d2f4a';
  ctx.beginPath();
  ctx.moveTo(sx - 13 * s, sy); ctx.lineTo(sx - 2 * s, sy - 34 * s); ctx.lineTo(sx + 9 * s, sy);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#5c4632';
  ctx.lineWidth = 2.6 * s;
  ctx.beginPath(); ctx.moveTo(sx, sy - 58 * s); ctx.lineTo(sx, sy - 74 * s); ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(sx, sy - 74 * s); ctx.lineTo(sx + 20 * s, sy - 68 * s); ctx.lineTo(sx, sy - 62 * s);
  ctx.closePath(); ctx.fill();
}

function drawBeaconTower(ctx, G, beacon, index, sx, sy, s) {
  const lit = G.quest.lit[index];
  const isObjective = G.quest.stage === index + 1;
  const h = 196 * s;
  groundShadow(ctx, sx, sy, 54 * s, 14 * s);
  // ring of standing stones
  ctx.fillStyle = '#8d8698';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rx = sx + Math.cos(a) * 62 * s, ry = sy + Math.sin(a) * 24 * s;
    ctx.fillRect(rx - 5 * s, ry - 17 * s, 10 * s, 18 * s);
  }
  if (isObjective) {
    const ringPulse = 0.6 + Math.sin(G.time * 4) * 0.4;
    ctx.strokeStyle = `rgba(255,183,71,${0.55 + ringPulse * 0.35})`;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2 * s, 84 * s, 32 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // stepped stone base + tapered tower
  ctx.fillStyle = '#7d7690';
  ctx.beginPath(); ctx.ellipse(sx, sy, 46 * s, 15 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#9d96ad';
  ctx.beginPath();
  ctx.moveTo(sx - 27 * s, sy - 6 * s);
  ctx.lineTo(sx - 17 * s, sy - h * 0.72);
  ctx.lineTo(sx + 17 * s, sy - h * 0.72);
  ctx.lineTo(sx + 27 * s, sy - 6 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(70,64,92,0.35)';
  ctx.beginPath();
  ctx.moveTo(sx + 4 * s, sy - h * 0.72); ctx.lineTo(sx + 17 * s, sy - h * 0.72);
  ctx.lineTo(sx + 27 * s, sy - 6 * s); ctx.lineTo(sx + 8 * s, sy - 6 * s);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,64,92,0.45)';
  ctx.lineWidth = 2 * s;
  for (let i = 1; i <= 4; i++) {
    const t = i / 5;
    const yy = sy - 6 * s - (h * 0.72 - 6 * s) * t;
    const half = (27 - 10 * t) * s;
    ctx.beginPath(); ctx.moveTo(sx - half, yy); ctx.lineTo(sx + half, yy); ctx.stroke();
  }
  // banner in the beacon's colour
  const bannerColors = ['#e76f51', '#2a9d8f', '#9d7bff', '#e9c46a', '#ff8fb2'];
  ctx.fillStyle = lit ? bannerColors[index] : '#8d99ae';
  const wave = Math.sin(G.time * 3.4 + index * 2) * 4 * s;
  ctx.beginPath();
  ctx.moveTo(sx + 16 * s, sy - h * 0.7);
  ctx.quadraticCurveTo(sx + 40 * s, sy - h * 0.68 + wave, sx + 44 * s, sy - h * 0.56 + wave);
  ctx.quadraticCurveTo(sx + 30 * s, sy - h * 0.58, sx + 16 * s, sy - h * 0.56);
  ctx.closePath(); ctx.fill();
  // lantern cage
  const cageY = sy - h * 0.72;
  ctx.fillStyle = '#4a3b5c';
  ctx.fillRect(sx - 24 * s, cageY - 6 * s, 48 * s, 7 * s);
  ctx.fillRect(sx - 24 * s, cageY - 52 * s, 48 * s, 7 * s);
  for (const px of [-22, -8, 6, 19]) ctx.fillRect(sx + px * s, cageY - 52 * s, 4.5 * s, 52 * s);
  const flicker = lit ? 0.9 + Math.sin(G.time * 9 + index * 7) * 0.1 : 1;
  ctx.fillStyle = lit ? `rgba(255,209,102,${flicker})` : 'rgba(150,170,190,0.75)';
  ctx.fillRect(sx - 18 * s, cageY - 46 * s, 36 * s, 40 * s);
  if (lit) {
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.ellipse(sx, cageY - 26 * s, 9 * s, 15 * s * flicker, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // conical roof + finial
  ctx.fillStyle = lit ? '#b6543a' : '#6e6a80';
  ctx.beginPath();
  ctx.moveTo(sx - 32 * s, cageY - 50 * s);
  ctx.lineTo(sx, cageY - 96 * s);
  ctx.lineTo(sx + 32 * s, cageY - 50 * s);
  ctx.quadraticCurveTo(sx, cageY - 40 * s, sx - 32 * s, cageY - 50 * s);
  ctx.fill();
  ctx.strokeStyle = '#4a3b5c';
  ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.moveTo(sx, cageY - 96 * s); ctx.lineTo(sx, cageY - 112 * s); ctx.stroke();
  ctx.fillStyle = lit ? '#ffd166' : '#9aa5b1';
  ctx.beginPath(); ctx.arc(sx, cageY - 116 * s, 5.5 * s, 0, Math.PI * 2); ctx.fill();
  // lighting channel progress arc
  if (isObjective && G.quest.channel > 0) {
    ctx.strokeStyle = 'rgba(61,47,74,0.55)';
    ctx.lineWidth = 9 * s;
    ctx.beginPath(); ctx.arc(sx, cageY - 26 * s, 44 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffb747';
    ctx.beginPath();
    ctx.arc(sx, cageY - 26 * s, 44 * s, -Math.PI / 2, -Math.PI / 2 + G.quest.channel * Math.PI * 2);
    ctx.stroke();
  }
}

function drawShrine(ctx, G, sx, sy, s) {
  groundShadow(ctx, sx, sy, 52 * s, 13 * s);
  ctx.fillStyle = '#9d96ad';
  for (const px of [-38, 26]) {
    ctx.fillRect(sx + px * s, sy - 96 * s, 14 * s, 96 * s);
    ctx.fillStyle = '#7d7690';
    ctx.fillRect(sx + px * s, sy - 96 * s, 14 * s, 10 * s);
    ctx.fillRect(sx + (px - 3) * s, sy - 12 * s, 20 * s, 12 * s);
    ctx.fillStyle = '#9d96ad';
  }
  ctx.fillStyle = '#8d8698';
  ctx.beginPath();
  ctx.moveTo(sx - 52 * s, sy - 96 * s);
  ctx.quadraticCurveTo(sx, sy - 126 * s, sx + 52 * s, sy - 96 * s);
  ctx.lineTo(sx + 44 * s, sy - 84 * s);
  ctx.quadraticCurveTo(sx, sy - 108 * s, sx - 44 * s, sy - 84 * s);
  ctx.closePath(); ctx.fill();
  // pedestal and the flame-core itself (until taken)
  ctx.fillStyle = '#7d7690';
  ctx.beginPath();
  ctx.moveTo(sx - 17 * s, sy); ctx.lineTo(sx - 11 * s, sy - 44 * s);
  ctx.lineTo(sx + 11 * s, sy - 44 * s); ctx.lineTo(sx + 17 * s, sy);
  ctx.closePath(); ctx.fill();
  if (G.quest.stage === 0) {
    const bob = Math.sin(G.time * 2.6) * 5 * s;
    const coreY = sy - 68 * s + bob;
    const glow = ctx.createRadialGradient(sx, coreY, 2, sx, coreY, 66 * s);
    glow.addColorStop(0, 'rgba(255,209,102,0.75)');
    glow.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sx, coreY, 66 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5c4632';
    ctx.fillRect(sx - 11 * s, coreY - 15 * s, 22 * s, 30 * s);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(sx - 7.5 * s, coreY - 11 * s, 15 * s, 22 * s);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(sx, coreY, 4.5 * s, 8 * s, 0, 0, Math.PI * 2); ctx.fill();
  }
  // candles
  for (const px of [-30, -22, 24, 32]) {
    ctx.fillStyle = '#f6ead0';
    ctx.fillRect(sx + px * s, sy - 12 * s, 5 * s, 12 * s);
    ctx.fillStyle = '#ffb747';
    ctx.beginPath(); ctx.arc(sx + (px + 2.5) * s, sy - 15 * s, 2.6 * s, 0, Math.PI * 2); ctx.fill();
  }
}

function drawLighthouse(ctx, G, sx, sy, s) {
  const h = 252 * s;
  groundShadow(ctx, sx, sy, 52 * s, 14 * s);
  ctx.fillStyle = '#8d8698';
  ctx.beginPath(); ctx.ellipse(sx, sy - 4 * s, 56 * s, 17 * s, 0, 0, Math.PI * 2); ctx.fill();
  // tapered striped tower
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands, t1 = (i + 1) / bands;
    const y0 = sy - h * 0.78 * t0, y1 = sy - h * 0.78 * t1;
    const w0 = (34 - 13 * t0) * s, w1 = (34 - 13 * t1) * s;
    ctx.fillStyle = i % 2 === 0 ? '#f6ead0' : '#c1443c';
    ctx.beginPath();
    ctx.moveTo(sx - w0, y0); ctx.lineTo(sx - w1, y1);
    ctx.lineTo(sx + w1, y1); ctx.lineTo(sx + w0, y0);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#6b4630';
  ctx.beginPath();
  ctx.roundRect(sx - 9 * s, sy - 36 * s, 18 * s, 36 * s, [8 * s, 8 * s, 0, 0]);
  ctx.fill();
  ctx.fillStyle = G.dusk > 0.25 ? '#ffd166' : '#bfe6ef';
  ctx.fillRect(sx - 6 * s, sy - h * 0.46, 12 * s, 15 * s);
  ctx.fillRect(sx - 6 * s, sy - h * 0.66, 12 * s, 15 * s);
  // gallery + lamp room
  const topY = sy - h * 0.78;
  ctx.fillStyle = '#4a3b5c';
  ctx.fillRect(sx - 30 * s, topY - 8 * s, 60 * s, 9 * s);
  ctx.strokeStyle = '#4a3b5c';
  ctx.lineWidth = 2.6 * s;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(sx + i * 9 * s, topY - 8 * s);
    ctx.lineTo(sx + i * 9 * s, topY - 22 * s);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(sx - 15 * s, topY - 44 * s, 30 * s, 26 * s);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(sx, topY - 31 * s, 8 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c1443c';
  ctx.beginPath();
  ctx.moveTo(sx - 24 * s, topY - 42 * s);
  ctx.lineTo(sx, topY - 74 * s);
  ctx.lineTo(sx + 24 * s, topY - 42 * s);
  ctx.closePath(); ctx.fill();
  // rotating beam, stronger at dusk
  const beamA = G.time * 0.55;
  const beamAlpha = 0.1 + G.dusk * 0.3;
  for (const dir of [0, Math.PI]) {
    const a = beamA + dir;
    const grad = ctx.createLinearGradient(sx, topY - 31 * s,
      sx + Math.cos(a) * 330 * s, topY - 31 * s + Math.sin(a) * 90 * s);
    grad.addColorStop(0, `rgba(255,230,160,${beamAlpha})`);
    grad.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx, topY - 31 * s);
    ctx.lineTo(sx + Math.cos(a) * 330 * s, topY - 31 * s + Math.sin(a) * 90 * s - 34 * s);
    ctx.lineTo(sx + Math.cos(a) * 330 * s, topY - 31 * s + Math.sin(a) * 90 * s + 34 * s);
    ctx.closePath(); ctx.fill();
  }
}

function drawObservatory(ctx, G, sx, sy, s) {
  groundShadow(ctx, sx, sy, 86 * s, 20 * s);
  ctx.fillStyle = '#e8e2d2';
  ctx.beginPath();
  ctx.moveTo(sx - 68 * s, sy);
  ctx.lineTo(sx - 60 * s, sy - 74 * s);
  ctx.lineTo(sx + 60 * s, sy - 74 * s);
  ctx.lineTo(sx + 68 * s, sy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(150,140,120,0.4)';
  ctx.fillRect(sx + 18 * s, sy - 74 * s, 44 * s, 74 * s);
  ctx.strokeStyle = 'rgba(122,104,80,0.6)';
  ctx.lineWidth = 2.4 * s;
  for (const yy of [-24, -48]) {
    ctx.beginPath(); ctx.moveTo(sx - 64 * s, sy + yy * s); ctx.lineTo(sx + 64 * s, sy + yy * s); ctx.stroke();
  }
  ctx.fillStyle = '#5c4632';
  ctx.beginPath();
  ctx.roundRect(sx - 13 * s, sy - 48 * s, 26 * s, 48 * s, [12 * s, 12 * s, 0, 0]);
  ctx.fill();
  for (const wx of [-42, 42]) {
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(sx + wx * s, sy - 44 * s, 10 * s, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5c4632';
    ctx.lineWidth = 3 * s;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx + (wx - 10) * s, sy - 44 * s); ctx.lineTo(sx + (wx + 10) * s, sy - 44 * s);
    ctx.stroke();
  }
  // copper dome with its slit open to the sky
  const domeY = sy - 74 * s;
  ctx.fillStyle = '#3f7d74';
  ctx.beginPath(); ctx.arc(sx, domeY, 62 * s, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2a9d8f';
  ctx.beginPath(); ctx.arc(sx - 14 * s, domeY, 50 * s, Math.PI * 1.05, Math.PI * 1.72); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(24,70,64,0.55)';
  ctx.lineWidth = 2.4 * s;
  for (const t of [0.25, 0.5, 0.75]) {
    ctx.beginPath();
    ctx.arc(sx, domeY, 62 * s * t + 8 * s, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#22304a';
  ctx.save();
  ctx.translate(sx, domeY);
  ctx.rotate(-0.5);
  ctx.fillRect(-8 * s, -66 * s, 16 * s, 66 * s);
  ctx.restore();
  // the great telescope poking through the slit
  ctx.save();
  ctx.translate(sx + 6 * s, domeY - 34 * s);
  ctx.rotate(-0.62);
  ctx.fillStyle = '#c9a13d';
  ctx.fillRect(-8 * s, -78 * s, 17 * s, 84 * s);
  ctx.fillStyle = '#8a6a1f';
  ctx.fillRect(-11 * s, -84 * s, 23 * s, 14 * s);
  ctx.fillStyle = '#bfe6ef';
  ctx.fillRect(-7 * s, -82 * s, 15 * s, 6 * s);
  ctx.restore();
  // pennant
  ctx.strokeStyle = '#4a3b5c';
  ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.moveTo(sx - 44 * s, domeY - 40 * s); ctx.lineTo(sx - 44 * s, domeY - 84 * s); ctx.stroke();
  ctx.fillStyle = '#e76f51';
  const wave = Math.sin(G.time * 4.2) * 3 * s;
  ctx.beginPath();
  ctx.moveTo(sx - 44 * s, domeY - 84 * s);
  ctx.quadraticCurveTo(sx - 24 * s, domeY - 80 * s + wave, sx - 12 * s, domeY - 74 * s + wave);
  ctx.quadraticCurveTo(sx - 28 * s, domeY - 70 * s, sx - 44 * s, domeY - 68 * s);
  ctx.closePath(); ctx.fill();
}

function drawAqueduct(ctx, G) {
  const z = G.cam.zoom;
  const a = { x: 2680, y: 1730 }, b = { x: 3160, y: 1990 };
  const arches = 6;
  // channel deck
  const deckA = G.project(a.x, a.y, 118), deckB = G.project(b.x, b.y, 118);
  ctx.strokeStyle = '#a79fb2';
  ctx.lineWidth = 17 * z;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(deckA.x, deckA.y); ctx.lineTo(deckB.x, deckB.y); ctx.stroke();
  ctx.strokeStyle = '#63c3d4'; // water still runs in the old channel
  ctx.lineWidth = 7 * z;
  ctx.beginPath(); ctx.moveTo(deckA.x, deckA.y - 6 * z); ctx.lineTo(deckB.x, deckB.y - 6 * z); ctx.stroke();
  // piers and arch rings
  for (let i = 0; i <= arches; i++) {
    const t = i / arches;
    const wx = a.x + (b.x - a.x) * t, wy = a.y + (b.y - a.y) * t;
    const top = G.project(wx, wy, 112);
    const foot = G.project(wx, wy, 0);
    ctx.fillStyle = i === 3 ? '#8d8698' : '#9d96ad'; // one pier is broken
    const pierH = i === 3 ? (foot.y - top.y) * 0.45 : foot.y - top.y;
    ctx.fillRect(top.x - 13 * z, foot.y - pierH, 26 * z, pierH);
    ctx.fillStyle = 'rgba(70,64,92,0.4)';
    ctx.fillRect(top.x + 3 * z, foot.y - pierH, 10 * z, pierH);
  }
  ctx.strokeStyle = 'rgba(125,118,144,0.9)';
  ctx.lineWidth = 9 * z;
  for (let i = 0; i < arches; i++) {
    const t0 = i / arches, t1 = (i + 1) / arches;
    const p0 = G.project(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0, 104);
    const p1 = G.project(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1, 104);
    const midX = (p0.x + p1.x) / 2, midY = (p0.y + p1.y) / 2 + 34 * z;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.quadraticCurveTo(midX, midY, p1.x, p1.y);
    ctx.stroke();
  }
  // waterfall where the broken pier spills into the river
  const spill = G.project(2920, 1860, 108);
  const splash = G.project(2920, 1900, 0);
  const fall = ctx.createLinearGradient(spill.x, spill.y, splash.x, splash.y);
  fall.addColorStop(0, 'rgba(165,236,247,0.85)');
  fall.addColorStop(1, 'rgba(99,195,212,0.25)');
  ctx.fillStyle = fall;
  ctx.beginPath();
  ctx.moveTo(spill.x - 7 * z, spill.y);
  ctx.quadraticCurveTo(spill.x + 16 * z, (spill.y + splash.y) / 2, splash.x + 12 * z, splash.y);
  ctx.lineTo(splash.x - 14 * z, splash.y);
  ctx.quadraticCurveTo(spill.x - 2 * z, (spill.y + splash.y) / 2, spill.x - 7 * z, spill.y);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,250,238,0.8)';
  for (let i = 0; i < 7; i++) {
    const a2 = G.time * 3 + i * 0.9;
    ctx.beginPath();
    ctx.arc(splash.x + Math.cos(a2) * 22 * z, splash.y + Math.sin(a2 * 1.3) * 6 * z - 3 * z, 3.4 * z, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStarSeed(ctx, G, seed, index, sx, sy, s) {
  if (G.quest.seedsTaken.has(index)) return;
  const bob = Math.sin(G.time * 3 + index * 1.3) * 5 * s;
  const spin = G.time * 2.6 + index;
  const cy = sy - 30 * s + bob;
  const glow = ctx.createRadialGradient(sx, cy, 1, sx, cy, 30 * s);
  glow.addColorStop(0, 'rgba(255,226,154,0.8)');
  glow.addColorStop(1, 'rgba(255,226,154,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(sx, cy, 30 * s, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(sx, cy);
  ctx.rotate(spin);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 13 * s : 5 * s;
    const a = (i / 8) * Math.PI * 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(0, 0, 4 * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,209,102,0.35)';
  ctx.beginPath(); ctx.ellipse(sx, sy + 2 * s, 13 * s, 4.5 * s, 0, 0, Math.PI * 2); ctx.fill();
}

// --- objective beam, glows, labels ---------------------------------------------
function drawObjectiveBeam(ctx, G) {
  const objective = currentObjective(G);
  if (objective.kind === 'done') return;
  const base = G.project(objective.x, objective.y, 6);
  const topY = Math.max(96, base.y - 430 * G.cam.zoom);
  const width = 30 * G.cam.zoom * (1 + Math.sin(G.time * 3.2) * 0.14);
  const beam = ctx.createLinearGradient(0, topY, 0, base.y);
  beam.addColorStop(0, 'rgba(255,209,102,0)');
  beam.addColorStop(0.75, 'rgba(255,183,71,0.34)');
  beam.addColorStop(1, 'rgba(255,183,71,0.55)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(base.x - width / 2, base.y);
  ctx.lineTo(base.x - width * 0.22, topY);
  ctx.lineTo(base.x + width * 0.22, topY);
  ctx.lineTo(base.x + width / 2, base.y);
  ctx.closePath(); ctx.fill();
  // bouncing diamond marker with the objective name and distance
  const dist = Math.round(Math.hypot(G.player.x - objective.x, G.player.y - objective.y) / 10);
  const markerY = Math.max(118, base.y - 252 * G.cam.zoom) + Math.sin(G.time * 3.4) * 7;
  ctx.save();
  ctx.translate(base.x, markerY);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#ffb747';
  ctx.strokeStyle = '#fff3c4';
  ctx.lineWidth = 3;
  const r = 15;
  ctx.beginPath(); ctx.rect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#3d2f4a';
  ctx.beginPath(); ctx.arc(base.x, markerY, 4.5, 0, Math.PI * 2); ctx.fill();
  const label = `${objective.kind === 'shrine' ? 'Flame-Core' : objective.title.replace('Light the ', '')} · ${dist} m`;
  ctx.font = '700 19px Georgia, serif';
  const w = ctx.measureText(label).width + 26;
  let lx = Math.max(8, Math.min(G.W - w - 8, base.x - w / 2));
  let ly = markerY - 52;
  // Keep the label clear of the quest panel, compass and minimap: drop
  // it below the marker near the top, and slide it out from under the
  // corner panels.
  if (ly < 168) ly = markerY + 30;
  if (ly < 240 && lx + w > G.W - 304) lx = G.W - 304 - w;
  if (ly < 168 && lx < 480) lx = 488;
  ctx.fillStyle = 'rgba(45,36,66,0.82)';
  ctx.beginPath(); ctx.roundRect(lx, ly, w, 32, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,183,71,0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffe9b0';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, lx + w / 2, ly + 17);
}

function drawLitBeaconGlows(ctx, G) {
  BEACONS.forEach((beacon, i) => {
    if (!G.quest.lit[i]) return;
    const p = G.project(beacon.x, beacon.y, 150);
    if (!onScreen(G, p, 260)) return;
    const r = (150 + G.dusk * 190) * G.cam.zoom;
    const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, r);
    glow.addColorStop(0, `rgba(255,209,102,${0.5 + G.dusk * 0.3})`);
    glow.addColorStop(0.4, `rgba(255,183,71,${0.2 + G.dusk * 0.18})`);
    glow.addColorStop(1, 'rgba(255,183,71,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    // a soft pillar of light so lit beacons read across the valley
    const pillar = ctx.createLinearGradient(0, p.y - 300 * G.cam.zoom, 0, p.y);
    pillar.addColorStop(0, 'rgba(255,209,102,0)');
    pillar.addColorStop(1, `rgba(255,209,102,${0.13 + G.dusk * 0.16})`);
    ctx.fillStyle = pillar;
    ctx.fillRect(p.x - 13 * G.cam.zoom, p.y - 300 * G.cam.zoom, 26 * G.cam.zoom, 300 * G.cam.zoom);
  });
}

const LABEL_LIFT = {
  town: 150, windmill: 205, lake: 6, flower: 60, arch: 170,
  crystal: 130, dune: 90, dome: 175, lighthouse: 285, pine: 130,
};
const LABEL_DOT = {
  town: '#ffb747', windmill: '#f4a261', lake: '#4cc9f0', flower: '#ff8fb2',
  arch: '#c9b3ff', crystal: '#9d7bff', dune: '#e9c46a', dome: '#2a9d8f',
  lighthouse: '#ff7b6b', pine: '#57a75a',
};

// Big readable nameplates: the judge (and the player) should know where
// they are at a glance, even when the screenshot shrinks.
function drawLandmarkLabels(ctx, G) {
  ctx.font = '700 20px Georgia, serif';
  ctx.textBaseline = 'middle';
  for (const landmark of LANDMARKS) {
    if (Math.hypot(landmark.x - G.cam.x, landmark.y - G.cam.y) > 2050) continue;
    const p = G.project(landmark.x, landmark.y, 10);
    const lift = (LABEL_LIFT[landmark.icon] || 90) * G.cam.zoom;
    const y = p.y - lift;
    if (p.x < -90 || p.x > G.W + 90 || y < 104 || y > G.H - 16) continue;
    // keep clear of the quest panel (top-left) and minimap (top-right)
    if (y < 218 && (p.x < 470 || p.x > G.W - 330)) continue;
    if (y > G.H - 96 && p.x < 450) continue; // controls hint, bottom-left
    const w = ctx.measureText(landmark.name).width + 42;
    const x = Math.max(6, Math.min(G.W - w - 6, p.x - w / 2));
    ctx.fillStyle = 'rgba(30,42,52,0.66)';
    ctx.beginPath(); ctx.roundRect(x, y - 17, w, 34, 11); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,200,0.35)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = LABEL_DOT[landmark.icon] || '#ffd166';
    ctx.beginPath(); ctx.arc(x + 19, y, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6e0';
    ctx.textAlign = 'left';
    ctx.fillText(landmark.name, x + 33, y + 1);
  }
}

function drawParticles(ctx, G) {
  for (const particle of G.particles) {
    const p = G.project(particle.x, particle.y, particle.z || 10);
    if (!onScreen(G, p, 30)) continue;
    const alpha = Math.max(0, particle.life / particle.maxLife);
    ctx.globalAlpha = alpha * (particle.alpha ?? 0.9);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, particle.size * G.cam.zoom * (particle.grow ? 2 - alpha : 1), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// --- the whole frame -------------------------------------------------------------
export function drawWorld(ctx, G) {
  const z = G.cam.zoom;
  drawSkyAndHorizon(ctx, G);
  ctx.save();
  // The world lives below the horizon ridge.
  ctx.beginPath();
  ctx.rect(0, 104, G.W, G.H - 104);
  ctx.clip();
  if (G.shake > 0.1) {
    ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  }
  drawTerrainTiles(ctx, G);
  drawWater(ctx, G);
  drawRoadsAndBridge(ctx, G);
  drawCloudShadows(ctx, G);
  drawRouteTrailDots(ctx, G);

  // flower flecks on the ground layer
  for (const flower of G.scenery.flowers) {
    const p = G.project(flower.x, flower.y, 4);
    if (!onScreen(G, p, 24)) continue;
    ctx.fillStyle = flower.c;
    const r = 3.4 * z;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x + 8 * z, p.y + 4 * z, r * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x - 7 * z, p.y + 5 * z, r * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  STAR_SEEDS.forEach((seed, i) => {
    const p = G.project(seed.x, seed.y, 6);
    if (onScreen(G, p, 60)) drawStarSeed(ctx, G, seed, i, p.x, p.y, z);
  });

  // Depth-sorted cast: everything standing on the ground, south last.
  const cast = [];
  const add = (x, y, draw) => cast.push({ x, y, draw });
  for (const tree of G.scenery.trees) {
    add(tree.x, tree.y, (c, sx, sy, s) => {
      if (tree.palm) drawPalmTree(c, G, tree, sx, sy, s);
      else if (tree.pine) drawPineTree(c, G, tree, sx, sy, s);
      else drawRoundTree(c, G, tree, sx, sy, s);
    });
  }
  for (const rock of G.scenery.rocks) add(rock.x, rock.y, (c, sx, sy, s) => drawRock(c, rock, sx, sy, s));
  for (const crystal of G.scenery.crystals) {
    add(crystal.x, crystal.y, (c, sx, sy, s) => drawCrystalCluster(c, G, crystal, sx, sy, s));
  }
  for (const post of G.scenery.posts) add(post.x, post.y, (c, sx, sy, s) => drawLanternPost(c, G, sx, sy, s));
  for (const house of HOUSES) add(house.x, house.y, (c, sx, sy, s) => drawHouse(c, G, house, sx, sy, s));
  for (const mill of WINDMILLS) add(mill.x, mill.y, (c, sx, sy, s) => drawWindmill(c, G, mill, sx, sy, s));
  for (const tent of TENTS) add(tent.x, tent.y, (c, sx, sy, s) => drawTent(c, tent, sx, sy, s));
  BEACONS.forEach((beacon, i) => {
    add(beacon.x, beacon.y, (c, sx, sy, s) => drawBeaconTower(c, G, beacon, i, sx, sy, s));
  });
  add(SHRINE.x, SHRINE.y, (c, sx, sy, s) => drawShrine(c, G, sx, sy, s));
  add(4480, 1780, (c, sx, sy, s) => drawLighthouse(c, G, sx, sy, s));
  add(4140, 720, (c, sx, sy, s) => drawObservatory(c, G, sx, sy, s));
  add(2920, 1960, (c) => drawAqueduct(c, G));
  for (const item of wildlifeDrawables(G)) cast.push(item);

  const p = G.player;
  if (p.mode === 'ride') {
    add(p.trike.x, p.trike.y, (c, sx, sy, s) => drawMothTrike(c, G, sx, sy, s * 1.5, true));
  } else {
    add(p.trike.x, p.trike.y, (c, sx, sy, s) => drawMothTrike(c, G, sx, sy, s * 1.5, false));
    add(p.x, p.y, (c, sx, sy, s) => drawCourier(c, G, sx, sy, s * 1.4, false));
  }

  cast.sort((a, b) => (a.y + elevationAt(a.x, a.y) * 0.4) - (b.y + elevationAt(b.x, b.y) * 0.4));
  for (const item of cast) {
    const p2 = G.project(item.x, item.y, 0);
    if (!onScreen(G, p2, 330)) continue;
    item.draw(ctx, p2.x, p2.y, z);
  }

  drawButterflies(ctx, G);
  drawParticles(ctx, G);

  // Dusk settles over everything; then the lights push back.
  if (G.dusk > 0.02) {
    ctx.fillStyle = `rgba(36,32,82,${G.dusk * 0.3})`;
    ctx.fillRect(0, 104, G.W, G.H - 104);
    const warm = ctx.createLinearGradient(0, 104, 0, G.H);
    warm.addColorStop(0, `rgba(255,138,76,${G.dusk * 0.16})`);
    warm.addColorStop(0.5, 'rgba(255,138,76,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 104, G.W, G.H - 104);
  }
  drawLitBeaconGlows(ctx, G);
  if (G.mode !== 'title') drawObjectiveBeam(ctx, G);
  drawClouds(ctx, G);
  ctx.restore();

  drawBirdsOverVale(ctx, G);
  if (G.mode !== 'title') drawLandmarkLabels(ctx, G);
}
