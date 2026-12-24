// map-screen.js — the full-screen parchment map (M / Tab). It paints the
// same terrain, roads and river as the minimap, large enough to plan a
// route by: every landmark labelled, beacons lit or dark, star-seeds
// still glinting, the golden quest route and your cyan waypoint route,
// and a legend explaining the choice between the steep shortcut and the
// long safe road. Click anywhere to drop a waypoint there.

import { BEACONS, LANDMARKS, STAR_SEEDS, WORLD_H, WORLD_W } from './world.js';
import { paintMapTerrain } from './hud.js';
import { currentObjective } from './quests.js';

export function fullMapRect(G) {
  const h = Math.min(G.H - 176, 540);
  const w = h * (WORLD_W / WORLD_H);
  return { x: (G.W - w) / 2 - 96, y: (G.H - h) / 2 + 30, w, h };
}

export function fullMapToWorld(G, mx, my) {
  const r = fullMapRect(G);
  if (mx < r.x || mx > r.x + r.w || my < r.y || my > r.y + r.h) return null;
  return {
    x: ((mx - r.x) / r.w) * WORLD_W,
    y: ((my - r.y) / r.h) * WORLD_H,
  };
}

function strokeRoute(ctx, route, sx, sy, color, width, dashOffset) {
  if (!route || route.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash([13, 10]);
  ctx.lineDashOffset = -dashOffset;
  ctx.beginPath();
  route.forEach((point, i) => {
    if (i === 0) ctx.moveTo(sx(point.x), sy(point.y));
    else ctx.lineTo(sx(point.x), sy(point.y));
  });
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawFullMapScreen(ctx, G) {
  ctx.fillStyle = 'rgba(24,22,44,0.78)';
  ctx.fillRect(0, 0, G.W, G.H);
  const r = fullMapRect(G);
  // parchment frame
  ctx.fillStyle = '#e9d9b4';
  ctx.beginPath(); ctx.roundRect(r.x - 16, r.y - 16, r.w + 32, r.h + 32, 18); ctx.fill();
  ctx.strokeStyle = '#8a6a44';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 8); ctx.clip();
  const { sx, sy } = paintMapTerrain(ctx, r.x, r.y, r.w, r.h);
  // star-seeds
  ctx.fillStyle = '#ffb747';
  STAR_SEEDS.forEach((seed, i) => {
    if (G.quest.seedsTaken.has(i)) return;
    ctx.beginPath(); ctx.arc(sx(seed.x), sy(seed.y), 3.2, 0, Math.PI * 2); ctx.fill();
  });
  strokeRoute(ctx, G.wayRoute, sx, sy, 'rgba(14,116,160,0.95)', 5, G.time * 30);
  strokeRoute(ctx, G.route, sx, sy, '#e76f51', 6.5, G.time * 38);
  // landmark names, big and inked; offsets hand-tuned so neighbouring
  // labels (windmills/beacon, aqueduct/lighthouse) never collide
  const LABEL_PLACE = {
    pinewatch: { side: 1, dy: 0 }, windmills: { side: -1, dy: -4 },
    lake: { side: 1, dy: 26 }, meadow: { side: 1, dy: 0 },
    aqueduct: { side: -1, dy: -26 }, crystal: { side: -1, dy: 46 },
    sand: { side: 1, dy: 0 }, observatory: { side: -1, dy: -6 },
    lighthouse: { side: -1, dy: -24 }, pinewood: { side: 1, dy: 0 },
  };
  ctx.font = '700 19px Georgia, serif';
  ctx.textBaseline = 'middle';
  for (const landmark of LANDMARKS) {
    const px = sx(landmark.x), py = sy(landmark.y);
    ctx.fillStyle = '#fff6e0';
    ctx.strokeStyle = '#3d2f4a';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const label = landmark.name;
    const tw = ctx.measureText(label).width;
    const place = LABEL_PLACE[landmark.id] || { side: 1, dy: 0 };
    let lx = place.side > 0 ? px + 12 : px - 12 - tw;
    lx = Math.max(r.x + 6, Math.min(lx, r.x + r.w - tw - 6));
    const ly = py + place.dy;
    ctx.fillStyle = 'rgba(246,234,208,0.88)';
    ctx.beginPath(); ctx.roundRect(lx - 5, ly - 13, tw + 10, 26, 7); ctx.fill();
    ctx.fillStyle = '#3d2f2a';
    ctx.textAlign = 'left';
    ctx.fillText(label, lx, ly + 1);
  }
  // beacons with names and state
  BEACONS.forEach((beacon, i) => {
    const px = sx(beacon.x), py = sy(beacon.y);
    const lit = G.quest.lit[i];
    if (G.quest.stage === i + 1) {
      ctx.strokeStyle = '#e76f51';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(px, py, 17 + Math.sin(G.time * 4.5) * 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = lit ? '#ffb747' : '#8d99ae';
    ctx.strokeStyle = '#3d2f4a';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.roundRect(px - 8, py - 11, 16, 22, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = lit ? '#fff3c4' : '#c8d2de';
    ctx.fillRect(px - 4, py - 6, 8, 12);
    ctx.font = '700 15.5px Georgia, serif';
    const shortBeacon = ['Windmill', 'Mirror Lake', 'Crystal', 'Sand Hollow', 'Sunspire'][i];
    const label = `${i + 1}. ${shortBeacon} Beacon${lit ? ' — lit' : ''}`;
    const tw = ctx.measureText(label).width;
    let lx = px + 14;
    if (lx + tw > r.x + r.w - 6) lx = px - 14 - tw;
    ctx.fillStyle = 'rgba(61,47,74,0.88)';
    ctx.beginPath(); ctx.roundRect(lx - 5, py + 14, tw + 10, 24, 7); ctx.fill();
    ctx.fillStyle = lit ? '#ffd166' : '#e8e2d2';
    ctx.textAlign = 'left';
    ctx.fillText(label, lx, py + 27);
  });
  if (G.waypoint) {
    const px = sx(G.waypoint.x), py = sy(G.waypoint.y);
    ctx.strokeStyle = '#0e74a0';
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(px - 10, py - 10); ctx.lineTo(px + 10, py + 10);
    ctx.moveTo(px + 10, py - 10); ctx.lineTo(px - 10, py + 10);
    ctx.stroke();
  }
  if (G.player.mode === 'foot') {
    ctx.fillStyle = '#e76f51';
    ctx.strokeStyle = '#fff6e0';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(sx(G.player.trike.x), sy(G.player.trike.y), 7, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  // courier arrow + "you are here"
  const px = sx(G.player.x), py = sy(G.player.y);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(G.player.faceAngle);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1f7a72';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(16, 0); ctx.lineTo(-11, -10); ctx.lineTo(-6, 0); ctx.lineTo(-11, 10);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.font = '800 16px Georgia, serif';
  ctx.fillStyle = '#1f5a52';
  ctx.textAlign = 'right';
  ctx.fillText('YOU', px - 22, py + 1);
  // compass rose
  const cx = r.x + r.w - 52, cy = r.y + 52;
  ctx.strokeStyle = 'rgba(61,47,42,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#c1443c';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 32); ctx.lineTo(cx + 8, cy); ctx.lineTo(cx - 8, cy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3d2f2a';
  ctx.font = '800 19px Georgia, serif';
  ctx.fillText('N', cx, cy - 46);
  ctx.restore();

  // title + objective strip
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6e0';
  ctx.font = '800 38px Georgia, serif';
  ctx.fillText('The Vale of Nine Lanterns', G.W / 2 - 90, r.y - 44);
  const objective = currentObjective(G);
  ctx.font = 'italic 19px Georgia, serif';
  ctx.fillStyle = '#ffd9a0';
  const dist = Math.round(Math.hypot(G.player.x - objective.x, G.player.y - objective.y) / 10);
  ctx.fillText(
    objective.kind === 'done' ? objective.title : `${objective.title} — ${dist} m by the golden route`,
    G.W / 2 - 90, r.y + r.h + 48);

  drawMapLegend(ctx, G, r);
}

function drawMapLegend(ctx, G, r) {
  const x = r.x + r.w + 44;
  const y = r.y - 6;
  const w = G.W - x - 22;
  if (w < 190) return;
  ctx.fillStyle = 'rgba(30,36,54,0.9)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 536, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,200,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff6e0';
  ctx.font = '800 23px Georgia, serif';
  ctx.fillText('Legend', x + 20, y + 40);
  const rows = [
    ['#e76f51', '— —', 'Quest route (roads)'],
    ['#4cc9f0', '— —', 'Your waypoint route'],
    ['#ffb747', '▣', 'Beacon lit'],
    ['#8d99ae', '▣', 'Beacon dark'],
    ['#ffb747', '★', 'Star-seed'],
    ['#e76f51', '●', 'Parked moth-trike'],
    ['#ffffff', '➤', 'You, the courier'],
  ];
  ctx.font = '600 17.5px Georgia, serif';
  rows.forEach(([color, glyph, text], i) => {
    const ly = y + 80 + i * 31;
    ctx.fillStyle = color;
    ctx.font = '800 19px Georgia, serif';
    ctx.fillText(glyph, x + 20, ly);
    ctx.fillStyle = 'rgba(255,246,224,0.94)';
    ctx.font = '600 17.5px Georgia, serif';
    ctx.fillText(text, x + 74, ly);
  });
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 19px Georgia, serif';
  ctx.fillText('Choosing a route', x + 20, y + 80 + rows.length * 31 + 18);
  ctx.fillStyle = 'rgba(255,246,224,0.9)';
  ctx.font = 'italic 16.5px Georgia, serif';
  const notes = [
    'The bridge is the only dry',
    'crossing of Mirror Lake.',
    'Summit switchbacks are short',
    'but steep — the trike crawls.',
    'The lighthouse coast road is',
    'long, flat and fast.',
    '',
    'Click the map to set a',
    'waypoint. M closes the map.',
  ];
  notes.forEach((line, i) => {
    ctx.fillText(line, x + 20, y + 80 + rows.length * 31 + 46 + i * 22);
  });
}
