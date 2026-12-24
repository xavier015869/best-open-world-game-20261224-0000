// hud.js — everything the player reads at a glance: the quest panel with
// the current task and its distance, a large minimap with the planned
// route dashed across it, a compass with the objective bearing, stamina
// and speed readouts, toasts, and the title / pause / win screens.
// Text is deliberately big: it must survive a screenshot being shrunk.

import { BEACONS, LANDMARKS, LAKE, RIVER, ROADS, STAR_SEEDS, WORLD_H, WORLD_W } from './world.js';
import { currentObjective, formatClock } from './quests.js';
import { nearTrike } from './player.js';

const PANEL = 'rgba(30,36,54,0.84)';
const CREAM = '#fff6e0';
const GOLD = '#ffb747';

function panel(ctx, x, y, w, h, radius = 14) {
  ctx.fillStyle = PANEL;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,200,0.28)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawButton(ctx, G, id, x, y, w, h, label, primary) {
  const hover = G.input.mouse.x >= x && G.input.mouse.x <= x + w
    && G.input.mouse.y >= y && G.input.mouse.y <= y + h;
  ctx.fillStyle = primary ? (hover ? '#ffc65c' : GOLD) : (hover ? 'rgba(70,82,110,0.95)' : 'rgba(48,58,84,0.92)');
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = primary ? '#fff3c4' : 'rgba(255,240,200,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = primary ? '#3d2f1a' : CREAM;
  ctx.font = '700 21px Georgia, serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  G.buttons.push({ id, x, y, w, h });
}

export function minimapRect(G) {
  return { x: G.W - 292, y: 16, w: 276, h: 207 };
}

export function minimapToWorld(G, mx, my) {
  const r = minimapRect(G);
  return {
    x: ((mx - r.x) / r.w) * WORLD_W,
    y: ((my - r.y) / r.h) * WORLD_H,
  };
}

// Simplified terrain painting shared in spirit with the full map: biome
// blobs, the lake, the sea, the river and every road, so the minimap is
// recognisably the same valley you are standing in.
export function paintMapTerrain(ctx, x, y, w, h) {
  const sx = (wx) => x + (wx / WORLD_W) * w;
  const sy = (wy) => y + (wy / WORLD_H) * h;
  const blob = (wx, wy, rx, ry, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(sx(wx), sy(wy), (rx / WORLD_W) * w, (ry / WORLD_H) * h, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, '#6fae63');
  grad.addColorStop(1, '#87ba6d');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  blob(760, 820, 700, 560, '#4e8a5c');       // pinewood
  blob(2420, 1500, 640, 440, '#a5cc7d');     // ember meadow
  blob(3820, 2680, 760, 560, '#e8cb8f');     // sand hollow
  blob(3380, 980, 620, 520, '#8d94a8');     // crystal hills
  blob(1350, 1120, 560, 460, '#7fae62');     // terraces
  blob(4210, 620, 700, 600, '#a9b4c4');     // summit rock
  blob(4210, 620, 330, 280, '#eef3f8');      // snow cap
  blob(LAKE.x, LAKE.y, LAKE.rx + 50, LAKE.ry + 44, '#efdda9');
  blob(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, '#3fa7b8');
  ctx.fillStyle = '#35879e';                 // Gullcry sea
  ctx.fillRect(sx(4560), y, x + w - sx(4560), h);
  ctx.strokeStyle = '#63c3d4';
  ctx.lineWidth = Math.max(2, w * 0.008);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  RIVER.forEach(([rx, ry], i) => {
    if (i === 0) ctx.moveTo(sx(rx), sy(ry)); else ctx.lineTo(sx(rx), sy(ry));
  });
  ctx.stroke();
  ctx.strokeStyle = 'rgba(244,227,187,0.95)';
  ctx.lineWidth = Math.max(1.8, w * 0.006);
  for (const road of ROADS) {
    ctx.beginPath();
    road.forEach(([rx, ry], i) => {
      if (i === 0) ctx.moveTo(sx(rx), sy(ry)); else ctx.lineTo(sx(rx), sy(ry));
    });
    ctx.stroke();
  }
  return { sx, sy };
}

function strokeRouteOnMap(ctx, route, sx, sy, color, width, dashOffset) {
  if (!route || route.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash([9, 7]);
  ctx.lineDashOffset = -dashOffset;
  ctx.beginPath();
  route.forEach((point, i) => {
    if (i === 0) ctx.moveTo(sx(point.x), sy(point.y));
    else ctx.lineTo(sx(point.x), sy(point.y));
  });
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawMinimapWithRoute(ctx, G) {
  const r = minimapRect(G);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8, 14); ctx.clip();
  const { sx, sy } = paintMapTerrain(ctx, r.x, r.y, r.w, r.h);
  // star-seeds still glinting
  ctx.fillStyle = 'rgba(255,209,102,0.9)';
  STAR_SEEDS.forEach((seed, i) => {
    if (G.quest.seedsTaken.has(i)) return;
    ctx.beginPath(); ctx.arc(sx(seed.x), sy(seed.y), 2.1, 0, Math.PI * 2); ctx.fill();
  });
  strokeRouteOnMap(ctx, G.wayRoute, sx, sy, 'rgba(76,201,240,0.95)', 3.4, G.time * 26);
  strokeRouteOnMap(ctx, G.route, sx, sy, GOLD, 4.4, G.time * 34);
  // landmarks
  ctx.font = '700 11.5px Georgia, serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const shortNames = {
    pinewatch: 'Pinewatch', windmills: 'Windmills', lake: 'Mirror Lake',
    meadow: 'Meadow', aqueduct: 'Aqueduct', crystal: 'Crystal',
    sand: 'Sand Hollow', observatory: 'Observatory', lighthouse: 'Lighthouse',
    pinewood: 'Pinewood',
  };
  // East-side labels anchor to the left of their dot so they never
  // collide with each other along the coast.
  const leftAnchored = new Set(['observatory', 'crystal', 'lighthouse', 'sand', 'aqueduct']);
  for (const landmark of LANDMARKS) {
    const px = sx(landmark.x), py = sy(landmark.y);
    ctx.fillStyle = '#fff6e0';
    ctx.strokeStyle = 'rgba(45,36,66,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(px, py, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const label = shortNames[landmark.id];
    const tw = ctx.measureText(label).width;
    let lx = leftAnchored.has(landmark.id) ? px - 8 - tw : px + 7;
    lx = Math.max(r.x + 3, Math.min(lx, r.x + r.w - tw - 3));
    const ly = landmark.id === 'crystal' ? py + 13
      : landmark.id === 'aqueduct' ? py - 13
      : landmark.id === 'observatory' ? py - 12 : py;
    ctx.fillStyle = 'rgba(30,36,54,0.88)';
    ctx.fillText(label, lx + 1, ly + 1);
    ctx.fillStyle = '#fff6e0';
    ctx.fillText(label, lx, ly);
  }
  // beacons: lit gold lanterns, unlit grey, objective ringed and pulsing
  BEACONS.forEach((beacon, i) => {
    const px = sx(beacon.x), py = sy(beacon.y);
    const lit = G.quest.lit[i];
    if (G.quest.stage === i + 1) {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, 10 + Math.sin(G.time * 4.5) * 2.6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = lit ? '#ffd166' : '#8d99ae';
    ctx.strokeStyle = '#3d2f4a';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.roundRect(px - 5, py - 7, 10, 14, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = lit ? '#fff3c4' : '#c8d2de';
    ctx.fillRect(px - 2.4, py - 4, 4.8, 8);
  });
  if (G.waypoint) {
    const px = sx(G.waypoint.x), py = sy(G.waypoint.y);
    ctx.strokeStyle = '#4cc9f0';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(px - 7, py - 7); ctx.lineTo(px + 7, py + 7);
    ctx.moveTo(px + 7, py - 7); ctx.lineTo(px - 7, py + 7);
    ctx.stroke();
  }
  // the parked trike, then the courier arrow on top
  if (G.player.mode === 'foot') {
    ctx.fillStyle = '#e76f51';
    ctx.strokeStyle = '#fff6e0';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(sx(G.player.trike.x), sy(G.player.trike.y), 4.6, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  const px = sx(G.player.x), py = sy(G.player.y);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(G.player.faceAngle);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1f7a72';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(11, 0); ctx.lineTo(-8, -7); ctx.lineTo(-4, 0); ctx.lineTo(-8, 7);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  // frame + caption strip
  ctx.strokeStyle = 'rgba(255,240,200,0.75)';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.roundRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8, 14); ctx.stroke();
  ctx.fillStyle = 'rgba(30,36,54,0.88)';
  ctx.beginPath(); ctx.roundRect(r.x - 4, r.y + r.h - 24, r.w + 8, 28, [0, 0, 12, 12]); ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.font = '700 14px Georgia, serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('VALE MAP · click: waypoint · M: map', r.x + 8, r.y + r.h - 9);
  ctx.fillStyle = GOLD;
  ctx.font = '800 17px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText('N ↑', r.x + r.w - 6, r.y + 14);
}

function drawQuestPanel(ctx, G) {
  const objective = currentObjective(G);
  const x = 16, y = 16, w = 452, h = 138;
  panel(ctx, x, y, w, h);
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.roundRect(x, y, 9, h, [14, 0, 0, 14]); ctx.fill();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 14.5px Georgia, serif';
  ctx.fillText(objective.step, x + 24, y + 30);
  ctx.fillStyle = CREAM;
  ctx.font = '700 28px Georgia, serif';
  ctx.fillText(objective.title, x + 24, y + 64);
  ctx.fillStyle = 'rgba(255,246,224,0.82)';
  ctx.font = 'italic 16.5px Georgia, serif';
  ctx.fillText(objective.detail, x + 24, y + 90);
  // distance, seeds, beacon lanterns, clock
  const dist = Math.round(Math.hypot(G.player.x - objective.x, G.player.y - objective.y) / 10);
  ctx.font = '700 19px Georgia, serif';
  ctx.fillStyle = GOLD;
  ctx.fillText(objective.kind === 'done' ? '✦ free roam' : `◆ ${dist} m`, x + 24, y + 120);
  ctx.fillStyle = '#ffe29a';
  ctx.fillText(`★ ${G.quest.seedsTaken.size}/${STAR_SEEDS.length} star-seeds`, x + 138, y + 120);
  BEACONS.forEach((beacon, i) => {
    const lx = x + w - 128 + i * 25, ly = y + 108;
    ctx.fillStyle = G.quest.lit[i] ? '#ffd166' : 'rgba(141,153,174,0.75)';
    ctx.strokeStyle = 'rgba(255,246,224,0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.roundRect(lx, ly, 15, 20, 4); ctx.fill(); ctx.stroke();
    if (G.quest.lit[i]) {
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(lx + 4.5, ly + 5, 6, 10);
    }
  });
  if (G.quest.stage >= 1 && G.quest.stage <= 5) {
    ctx.fillStyle = 'rgba(255,246,224,0.75)';
    ctx.font = '600 15px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.fillText(formatClock(G.time - G.quest.startedAt), x + w - 18, y + 30);
    ctx.textAlign = 'left';
  }
}

function drawCompass(ctx, G) {
  const w = 372, h = 36, x = G.W / 2 - w / 2, y = 14;
  panel(ctx, x, y, w, h, 18);
  const heading = G.player.faceAngle; // 0 = east, -PI/2 = north
  const points = [
    { label: 'E', angle: 0 }, { label: 'S', angle: Math.PI / 2 },
    { label: 'W', angle: Math.PI }, { label: 'N', angle: -Math.PI / 2 },
    { label: 'NE', angle: -Math.PI / 4 }, { label: 'SE', angle: Math.PI / 4 },
    { label: 'SW', angle: Math.PI * 0.75 }, { label: 'NW', angle: -Math.PI * 0.75 },
  ];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 2, w - 8, h - 4, 16); ctx.clip();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const point of points) {
    let diff = point.angle - heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const px = G.W / 2 + (diff / (Math.PI * 0.62)) * (w / 2);
    if (px < x + 16 || px > x + w - 16) continue;
    const major = point.label.length === 1;
    ctx.fillStyle = point.label === 'N' ? '#ff8c69' : major ? CREAM : 'rgba(255,246,224,0.55)';
    ctx.font = major ? '800 19px Georgia, serif' : '700 13px Georgia, serif';
    ctx.fillText(point.label, px, y + h / 2 + 1);
  }
  const objective = currentObjective(G);
  if (objective.kind !== 'done') {
    const bearing = Math.atan2(objective.y - G.player.y, objective.x - G.player.x);
    let diff = bearing - heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const px = Math.max(x + 18, Math.min(x + w - 18, G.W / 2 + (diff / (Math.PI * 0.62)) * (w / 2)));
    ctx.save();
    ctx.translate(px, y + h / 2);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = GOLD;
    ctx.fillRect(-6.5, -6.5, 13, 13);
    ctx.restore();
  }
  ctx.restore();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(G.W / 2 - 7, y + h + 1); ctx.lineTo(G.W / 2 + 7, y + h + 1); ctx.lineTo(G.W / 2, y + h + 10);
  ctx.closePath(); ctx.fill();
}

function drawBottomReadouts(ctx, G) {
  const p = G.player;
  // controls hint, bottom-left
  panel(ctx, 16, G.H - 74, 408, 58, 12);
  ctx.fillStyle = 'rgba(255,246,224,0.92)';
  ctx.font = '600 15.5px Georgia, serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('WASD / arrows — move · Shift — sprint · E — ride trike', 30, G.H - 48);
  ctx.fillText('M — map · click minimap — waypoint · H — help · Esc — pause', 30, G.H - 26);
  // stamina or speedometer, bottom-right
  const w = 252, x = G.W - w - 16, y = G.H - 74;
  panel(ctx, x, y, w, 58, 12);
  if (p.mode === 'ride') {
    const kmh = Math.round(Math.abs(p.trike.speed) / 10);
    ctx.fillStyle = CREAM;
    ctx.font = '800 30px Georgia, serif';
    ctx.fillText(`${kmh}`, x + 18, y + 40);
    ctx.font = '600 15px Georgia, serif';
    ctx.fillStyle = 'rgba(255,246,224,0.8)';
    ctx.fillText('km/h · moth-trike', x + 18 + ctx.measureText(`${kmh}`).width + 34, y + 40);
    ctx.fillStyle = 'rgba(255,246,224,0.22)';
    ctx.beginPath(); ctx.roundRect(x + 118, y + 14, w - 136, 10, 5); ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.roundRect(x + 118, y + 14, (w - 136) * Math.min(1, Math.abs(p.trike.speed) / 545), 10, 5);
    ctx.fill();
  } else {
    ctx.fillStyle = CREAM;
    ctx.font = '700 16px Georgia, serif';
    ctx.fillText('STAMINA', x + 18, y + 26);
    ctx.fillStyle = 'rgba(255,246,224,0.22)';
    ctx.beginPath(); ctx.roundRect(x + 18, y + 34, w - 36, 13, 6); ctx.fill();
    ctx.fillStyle = p.stamina > 0.25 ? '#7bd88a' : '#ff8c69';
    ctx.beginPath(); ctx.roundRect(x + 18, y + 34, (w - 36) * p.stamina, 13, 6); ctx.fill();
  }
  drawButton(ctx, G, 'mute', G.W - 64, G.H - 132, 48, 48, G.audio.muted ? '✕' : '♪', false);
  drawButton(ctx, G, 'map', G.W - 128, G.H - 132, 56, 48, 'MAP', false);
}

function drawPromptAndToast(ctx, G) {
  const objective = currentObjective(G);
  const distObjective = Math.hypot(G.player.x - objective.x, G.player.y - objective.y);
  let prompt = null;
  if (G.player.mode === 'foot' && nearTrike(G)) prompt = 'E — Ride the moth-trike';
  else if (G.player.mode === 'ride' && distObjective < 150 && objective.kind === 'beacon') {
    prompt = 'E — Hop off to light the beacon';
  } else if (G.player.mode === 'foot' && objective.kind === 'beacon' && distObjective < 150) {
    prompt = G.quest.channel > 0
      ? `Lighting… ${Math.round(G.quest.channel * 100)}% — stay in the ring`
      : 'Stand in the golden ring to light the beacon';
  }
  if (prompt) {
    ctx.font = '700 21px Georgia, serif';
    const w = ctx.measureText(prompt).width + 44;
    const x = G.W / 2 - w / 2, y = G.H - 118;
    ctx.fillStyle = 'rgba(30,36,54,0.9)';
    ctx.beginPath(); ctx.roundRect(x, y, w, 44, 22); ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = CREAM;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(prompt, G.W / 2, y + 23);
  }
  if (G.toastText && G.time < G.toastUntil) {
    const fade = Math.min(1, (G.toastUntil - G.time) / 0.5);
    ctx.globalAlpha = fade;
    ctx.font = '700 21px Georgia, serif';
    const w = Math.min(G.W - 80, ctx.measureText(G.toastText).width + 48);
    const x = G.W / 2 - w / 2, y = 66;
    ctx.fillStyle = 'rgba(45,36,66,0.9)';
    ctx.beginPath(); ctx.roundRect(x, y, w, 46, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(255,183,71,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffe9b0';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(G.toastText, G.W / 2, y + 24);
    ctx.globalAlpha = 1;
  }
}

export function drawHud(ctx, G) {
  G.buttons = [];
  drawQuestPanel(ctx, G);
  drawMinimapWithRoute(ctx, G);
  drawCompass(ctx, G);
  drawBottomReadouts(ctx, G);
  drawPromptAndToast(ctx, G);
}

// --- full screens ---------------------------------------------------------------
export function drawTitleScreen(ctx, G) {
  G.buttons = [];
  const shadeGrad = ctx.createLinearGradient(0, 0, 0, G.H);
  shadeGrad.addColorStop(0, 'rgba(30,28,58,0.42)');
  shadeGrad.addColorStop(0.55, 'rgba(30,28,58,0.12)');
  shadeGrad.addColorStop(1, 'rgba(30,28,58,0.55)');
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(0, 0, G.W, G.H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 21px Georgia, serif';
  ctx.fillText('· A N   O P E N - W O R L D   C R O S S I N G ·', G.W / 2, 92);
  ctx.shadowColor = 'rgba(30,20,50,0.65)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = CREAM;
  ctx.font = '800 76px Georgia, serif';
  ctx.fillText('VALE OF NINE LANTERNS', G.W / 2, 168);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = 'rgba(255,246,224,0.95)';
  ctx.font = 'italic 23px Georgia, serif';
  ctx.fillText('Five beacons have gone dark. You are the courier who crosses the vale to relight them —', G.W / 2, 212);
  ctx.fillText('on foot, or by moth-trike, by bridge, coast road or the steep summit switchbacks.', G.W / 2, 244);
  // controls card
  const cardW = 760, cardX = G.W / 2 - cardW / 2, cardY = G.H - 252;
  panel(ctx, cardX, cardY, cardW, 132, 16);
  ctx.font = '600 19px Georgia, serif';
  ctx.fillStyle = CREAM;
  const lines = [
    'WASD / Arrows — walk & steer      Shift — sprint      E — ride / hop off',
    'M — full map      Click minimap — set waypoint      Mouse hold — walk there',
    'Follow the golden route, gather ★ star-seeds, light all 5 beacons',
  ];
  lines.forEach((line, i) => ctx.fillText(line, G.W / 2, cardY + 42 + i * 34));
  drawButton(ctx, G, 'start', G.W / 2 - 190, G.H - 104, 380, 62, '▶  Begin the crossing', true);
  ctx.fillStyle = 'rgba(255,246,224,0.85)';
  ctx.font = '600 16px Georgia, serif';
  ctx.fillText('or press Enter', G.W / 2, G.H - 22);
}

const HELP_LINES = [
  ['WASD / Arrow keys', 'Walk, or steer & throttle the trike'],
  ['Shift', 'Sprint (drains stamina)'],
  ['E', 'Ride the moth-trike / hop off'],
  ['M or Tab', 'Full-screen map of the vale'],
  ['Click minimap or map', 'Set a waypoint (cyan route)'],
  ['Hold mouse in world', 'Walk toward the pointer'],
  ['H', 'This help'],
  ['Esc / P', 'Pause'],
  ['R', 'Restart the crossing'],
  ['♪ button', 'Mute / unmute sound'],
];

export function drawHelpOverlay(ctx, G) {
  ctx.fillStyle = 'rgba(24,22,44,0.62)';
  ctx.fillRect(0, 0, G.W, G.H);
  const w = 680, h = 96 + HELP_LINES.length * 36;
  const x = G.W / 2 - w / 2, y = G.H / 2 - h / 2;
  panel(ctx, x, y, w, h, 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = CREAM;
  ctx.font = '800 32px Georgia, serif';
  ctx.fillText('How to cross the vale', G.W / 2, y + 52);
  ctx.font = '600 19px Georgia, serif';
  HELP_LINES.forEach(([key, what], i) => {
    const ly = y + 96 + i * 36;
    ctx.textAlign = 'right';
    ctx.fillStyle = GOLD;
    ctx.fillText(key, x + 300, ly);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,246,224,0.92)';
    ctx.fillText(what, x + 324, ly);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,246,224,0.75)';
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText('Press H or Esc to return', G.W / 2, y + h - 24);
}

export function drawPauseScreen(ctx, G) {
  G.buttons = [];
  ctx.fillStyle = 'rgba(24,22,44,0.58)';
  ctx.fillRect(0, 0, G.W, G.H);
  const w = 520, h = 330, x = G.W / 2 - w / 2, y = G.H / 2 - h / 2;
  panel(ctx, x, y, w, h, 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = CREAM;
  ctx.font = '800 42px Georgia, serif';
  ctx.fillText('Paused', G.W / 2, y + 74);
  ctx.font = 'italic 19px Georgia, serif';
  ctx.fillStyle = 'rgba(255,246,224,0.85)';
  const objective = currentObjective(G);
  ctx.fillText(objective.title, G.W / 2, y + 112);
  drawButton(ctx, G, 'resume', G.W / 2 - 170, y + 140, 340, 56, 'Resume the crossing', true);
  drawButton(ctx, G, 'restart', G.W / 2 - 170, y + 212, 340, 56, 'Restart from Pinewatch', false);
  ctx.font = '600 16px Georgia, serif';
  ctx.fillStyle = 'rgba(255,246,224,0.75)';
  ctx.fillText('Esc — resume · H — help', G.W / 2, y + h - 26);
}

export function drawWinScreen(ctx, G) {
  G.buttons = [];
  ctx.fillStyle = 'rgba(24,22,44,0.45)';
  ctx.fillRect(0, 0, G.W, G.H);
  const w = 720, h = 400, x = G.W / 2 - w / 2, y = G.H / 2 - h / 2 - 10;
  panel(ctx, x, y, w, h, 20);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 20); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 19px Georgia, serif';
  ctx.fillText('· A L L   F I V E   B E A C O N S   L I T ·', G.W / 2, y + 52);
  ctx.fillStyle = CREAM;
  ctx.font = '800 52px Georgia, serif';
  ctx.fillText('The Vale Glows Again', G.W / 2, y + 112);
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillStyle = 'rgba(255,246,224,0.92)';
  ctx.fillText('From the windmill terraces to the Sunspire summit,', G.W / 2, y + 152);
  ctx.fillText('every lantern burns. The crossing is yours, courier.', G.W / 2, y + 182);
  ctx.font = '700 24px Georgia, serif';
  ctx.fillStyle = GOLD;
  const timeText = G.quest.finishedIn != null ? formatClock(G.quest.finishedIn) : '—';
  ctx.fillText(`Crossing time ${timeText}   ·   ★ ${G.quest.seedsTaken.size}/${STAR_SEEDS.length} star-seeds`, G.W / 2, y + 232);
  drawButton(ctx, G, 'continue', G.W / 2 - 330, y + 268, 320, 58, 'Free roam the vale', true);
  drawButton(ctx, G, 'restart', G.W / 2 + 10, y + 268, 320, 58, 'Ride it again', false);
  ctx.font = '600 16px Georgia, serif';
  ctx.fillStyle = 'rgba(255,246,224,0.78)';
  ctx.fillText('Enter — free roam', G.W / 2, y + h - 24);
}
