// player.js — the courier and her moth-trike. On foot she has weight:
// acceleration, a sprint with stamina, scarf and cloak in the wind, and
// slopes that genuinely slow her. The trike steers like a vehicle —
// throttle, brake, reverse, turning that tightens with speed, dust off
// the wheels and a headlamp for dusk. E mounts and dismounts anywhere.

import { SQUASH, distToRoads, elevationAt, isWalkable, slopeAt } from './world.js';

const FOOT_SPEED = 248;
const SPRINT_SPEED = 378;
const TRIKE_TOP_SPEED = 545;

export function createPlayer(spawn, trikeHome) {
  return {
    x: spawn.x, y: spawn.y, vx: 0, vy: 0,
    faceAngle: -0.6, walkPhase: 0, moving: false, sprinting: false,
    stamina: 1, stepTimer: 0,
    mode: 'foot', // 'foot' | 'ride'
    trike: { x: trikeHome.x, y: trikeHome.y, angle: trikeHome.angle, speed: 0, wheelSpin: 0 },
  };
}

export function nearTrike(G) {
  const p = G.player, t = p.trike;
  return Math.hypot(p.x - t.x, p.y - t.y) < 105;
}

export function enterVehicle(G) {
  const p = G.player;
  p.mode = 'ride';
  p.x = p.trike.x; p.y = p.trike.y;
  p.vx = 0; p.vy = 0;
  G.audio.mountClunk();
  G.toast('Riding the moth-trike — W/S throttle, A/D steer, E to hop off', 2.6);
}

export function exitVehicle(G) {
  const p = G.player, t = p.trike;
  p.mode = 'foot';
  const side = t.angle + Math.PI / 2;
  p.x = t.x + Math.cos(side) * 62;
  p.y = t.y + Math.sin(side) * 62;
  if (!isWalkable(p.x, p.y)) { p.x = t.x - Math.cos(side) * 62; p.y = t.y - Math.sin(side) * 62; }
  t.speed = 0;
  G.audio.mountClunk();
}

// Try to move to (nx, ny); water and solid circles push back, sliding
// along the obstacle instead of sticking to it.
function moveWithCollision(G, body, nx, ny, radius) {
  const tryPos = (x, y) => {
    if (!isWalkable(x, y)) return null;
    let px = x, py = y;
    for (const s of G.solids) {
      const dx = px - s.x, dy = py - s.y;
      const rr = s.r + radius;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.01) {
        const d = Math.sqrt(d2);
        px = s.x + (dx / d) * rr;
        py = s.y + (dy / d) * rr;
      }
    }
    return isWalkable(px, py) ? { x: px, y: py } : null;
  };
  const full = tryPos(nx, ny);
  if (full) { body.x = full.x; body.y = full.y; return true; }
  const xOnly = tryPos(nx, body.y);
  if (xOnly) { body.x = xOnly.x; return true; }
  const yOnly = tryPos(body.x, ny);
  if (yOnly) { body.y = yOnly.y; return true; }
  return false;
}

export function updatePlayerOnFoot(G, dt) {
  const p = G.player;
  let intent = G.input.moveVector();
  // Holding the mouse down walks toward the pointer — mouse-only travel.
  if (intent.x === 0 && intent.y === 0 && G.input.mouse.down && !G.mapOpen) {
    const target = G.screenToWorld(G.input.mouse.x, G.input.mouse.y);
    const dx = target.x - p.x, dy = target.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 46) intent = { x: dx / d, y: dy / d };
  }
  const wantSprint = G.input.sprinting() && (intent.x !== 0 || intent.y !== 0);
  p.sprinting = wantSprint && p.stamina > 0.02;
  if (p.sprinting) p.stamina = Math.max(0, p.stamina - dt * 0.24);
  else p.stamina = Math.min(1, p.stamina + dt * 0.16);

  const slope = slopeAt(p.x, p.y);
  const onRoad = distToRoads(p.x, p.y) < 60;
  let top = p.sprinting ? SPRINT_SPEED : FOOT_SPEED;
  top *= onRoad ? 1.08 : 0.92;
  top *= Math.max(0.42, 1 - slope * 1.15); // the summit face is a climb
  if (elevationAt(p.x, p.y) > 200 && !onRoad) top *= 0.55;

  const accel = 1500;
  p.vx += (intent.x * top - p.vx) * Math.min(1, dt * (intent.x || intent.y ? 7 : 9));
  p.vy += (intent.y * top - p.vy) * Math.min(1, dt * (intent.x || intent.y ? 7 : 9));
  if (Math.abs(p.vx) < 2 && !intent.x) p.vx = 0;
  if (Math.abs(p.vy) < 2 && !intent.y) p.vy = 0;
  moveWithCollision(G, p, p.x + p.vx * dt, p.y + p.vy * dt, 16);

  const speed = Math.hypot(p.vx, p.vy);
  p.moving = speed > 24;
  if (p.moving) {
    p.faceAngle = Math.atan2(p.vy, p.vx);
    p.walkPhase += dt * speed * 0.052;
    p.stepTimer -= dt * speed;
    if (p.stepTimer <= 0) {
      p.stepTimer = 118;
      G.audio.footstep();
      if (p.sprinting) G.spawnDust(p.x, p.y + 8, 1, 0.5);
    }
  }
  p.speedNow = speed;
}

export function updateVehicleDriving(G, dt) {
  const p = G.player, t = p.trike;
  const throttle = G.input.throttle();
  const steer = G.input.steer();
  const onRoad = distToRoads(t.x, t.y) < 64;
  const slope = slopeAt(t.x, t.y);
  let top = onRoad ? TRIKE_TOP_SPEED : 330;
  top *= Math.max(0.3, 1 - slope * 1.5); // steep shortcut = crawling trike
  if (throttle > 0) t.speed += 340 * dt * (1 - Math.max(0, t.speed) / (top * 1.15));
  else if (throttle < 0) t.speed -= (t.speed > 8 ? 620 : 210) * dt;
  t.speed -= t.speed * dt * (onRoad ? 0.32 : 0.85); // rolling drag
  t.speed = Math.max(-150, Math.min(top, t.speed));
  if (Math.abs(t.speed) < 3 && throttle === 0) t.speed = 0;

  const turnRate = 2.15 * Math.min(1, Math.abs(t.speed) / 190) * Math.sign(t.speed || 1);
  t.angle += steer * turnRate * dt;
  const nx = t.x + Math.cos(t.angle) * t.speed * dt;
  const ny = t.y + Math.sin(t.angle) * t.speed * dt;
  if (!moveWithCollision(G, t, nx, ny, 30)) t.speed *= 0.35;
  t.wheelSpin += t.speed * dt * 0.045;
  p.x = t.x; p.y = t.y;
  p.faceAngle = t.angle;
  p.speedNow = Math.abs(t.speed);
  p.moving = Math.abs(t.speed) > 10;

  if (Math.abs(t.speed) > 130 && Math.random() < dt * 26) {
    const back = t.angle + Math.PI;
    G.spawnDust(
      t.x + Math.cos(back) * 44 + (Math.random() - 0.5) * 30,
      t.y + Math.sin(back) * 44 + (Math.random() - 0.5) * 20,
      1, Math.abs(t.speed) / TRIKE_TOP_SPEED);
  }
}

// --- drawing -----------------------------------------------------------------
function shadowEllipse(ctx, sx, sy, rx, ry, alpha) {
  ctx.fillStyle = `rgba(38,34,52,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

// The courier: teal cloak, ember scarf, satchel and the lantern core on
// her back, glowing once she carries the flame. Legs swing with the walk
// phase; the whole figure bobs and leans into a sprint.
export function drawCourier(ctx, G, sx, sy, scale, seated) {
  const p = G.player;
  const s = scale;
  const flip = Math.cos(p.faceAngle) < 0 ? -1 : 1;
  const bob = seated ? 0 : Math.abs(Math.sin(p.walkPhase)) * 3.2 * s * (p.moving ? 1 : 0.25);
  const lean = p.sprinting && p.moving ? 0.16 * flip : 0;
  const time = G.time;
  ctx.save();
  ctx.translate(sx, sy);
  if (!seated) shadowEllipse(ctx, 0, 2 * s, 17 * s, 6 * s, 0.32);
  ctx.scale(flip * s, s);
  ctx.rotate(lean * 0.4);
  const legSwing = seated ? 0 : Math.sin(p.walkPhase) * (p.moving ? 11 : 0);
  if (!seated) {
    ctx.strokeStyle = '#4a3b5c';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-3, -20); ctx.lineTo(-3 + legSwing, -2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, -20); ctx.lineTo(4 - legSwing, -2); ctx.stroke();
    // boots
    ctx.fillStyle = '#7a4a2e';
    ctx.fillRect(-7 + legSwing, -5, 10, 5);
    ctx.fillRect(0 - legSwing, -5, 10, 5);
  }
  const hipY = seated ? -16 : -22 - bob;
  // cloak
  const sway = Math.sin(time * 3.1) * 2 + (p.moving ? -4 : 0);
  ctx.fillStyle = '#1f7a72';
  ctx.beginPath();
  ctx.moveTo(-11, hipY + 4);
  ctx.quadraticCurveTo(-16 + sway, hipY - 16, -8, hipY - 30);
  ctx.lineTo(9, hipY - 30);
  ctx.quadraticCurveTo(14, hipY - 12, 11, hipY + 5);
  ctx.quadraticCurveTo(0, hipY + 10, -11, hipY + 4);
  ctx.fill();
  ctx.fillStyle = '#2a9d8f';
  ctx.beginPath();
  ctx.moveTo(-8, hipY - 30); ctx.lineTo(9, hipY - 30);
  ctx.lineTo(7, hipY - 6); ctx.lineTo(-6, hipY - 6);
  ctx.closePath(); ctx.fill();
  // belt + satchel
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(-8, hipY - 8, 16, 4.5);
  ctx.fillStyle = '#c98a3d';
  ctx.fillRect(-14, hipY - 6, 9, 11);
  ctx.fillStyle = '#a86f2c';
  ctx.fillRect(-14, hipY - 6, 9, 4);
  // arm swinging against the legs
  ctx.strokeStyle = '#1f7a72';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(5, hipY - 26);
  ctx.lineTo(seated ? 17 : 8 - legSwing * 0.7, seated ? hipY - 14 : hipY - 8);
  ctx.stroke();
  ctx.fillStyle = '#f2c49b';
  ctx.beginPath();
  ctx.arc(seated ? 18 : 8 - legSwing * 0.7, seated ? hipY - 14 : hipY - 7, 3.6, 0, Math.PI * 2);
  ctx.fill();
  // lantern core on her back — lit gold once the flame is carried
  const coreLit = G.quest.stage >= 1;
  ctx.fillStyle = '#5c4632';
  ctx.fillRect(-17, hipY - 30, 9, 13);
  ctx.fillStyle = coreLit ? '#ffd166' : '#9aa5b1';
  ctx.fillRect(-15.5, hipY - 27.5, 6, 8);
  if (coreLit) {
    const glow = ctx.createRadialGradient(-13, hipY - 23, 2, -13, hipY - 23, 30);
    glow.addColorStop(0, 'rgba(255,209,102,0.55)');
    glow.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(-13, hipY - 23, 30, 0, Math.PI * 2); ctx.fill();
  }
  // head, hood and hair
  const headY = hipY - 40;
  ctx.fillStyle = '#f2c49b';
  ctx.beginPath(); ctx.arc(1, headY, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5b3a6e';
  ctx.beginPath(); ctx.arc(-1, headY - 2, 10, Math.PI * 0.85, Math.PI * 2.05); ctx.fill();
  ctx.beginPath(); ctx.arc(-8, headY + 6, 4.5, 0, Math.PI * 2); ctx.fill(); // braid knot
  ctx.fillStyle = '#2b2340';
  ctx.beginPath(); ctx.arc(5.5, headY + 0.5, 1.7, 0, Math.PI * 2); ctx.fill(); // eye
  // ember scarf, streaming behind
  const flutter = Math.sin(time * 7 + p.walkPhase) * 3;
  const stream = p.mode === 'ride' ? 26 : p.sprinting ? 20 : p.moving ? 13 : 7;
  ctx.fillStyle = '#e76f51';
  ctx.beginPath();
  ctx.moveTo(-2, headY + 8);
  ctx.quadraticCurveTo(-stream * 0.6, headY + 6 + flutter, -stream, headY + 11 + flutter * 1.4);
  ctx.quadraticCurveTo(-stream * 0.55, headY + 13 + flutter, -1, headY + 13);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4a261';
  ctx.fillRect(-6, headY + 6.5, 13, 5.5);
  ctx.restore();
}

// The moth-trike: a wooden three-wheeler with translucent moth-wing
// canopy, cargo crates and a lantern headlamp. Drawn rotated to its
// heading in the oblique projection so it reads from any direction.
export function drawMothTrike(ctx, G, sx, sy, scale, withDriver) {
  const t = G.player.trike;
  const s = scale;
  const screenAngle = Math.atan2(Math.sin(t.angle) * SQUASH, Math.cos(t.angle));
  ctx.save();
  ctx.translate(sx, sy);
  shadowEllipse(ctx, 0, 4 * s, 52 * s, 15 * s, 0.34);
  // headlamp cone (under the body, over the road)
  if (G.dusk > 0.25 || withDriver) {
    ctx.save();
    ctx.rotate(screenAngle);
    const cone = ctx.createLinearGradient(40 * s, 0, 240 * s, 0);
    cone.addColorStop(0, `rgba(255,214,120,${0.52 * Math.max(G.dusk, 0.35)})`);
    cone.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(42 * s, 0);
    ctx.lineTo(245 * s, -52 * s);
    ctx.lineTo(245 * s, 52 * s);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.rotate(screenAngle);
  ctx.scale(s, s);
  const flap = Math.sin(G.time * (withDriver && Math.abs(t.speed) > 20 ? 16 : 3)) * 0.14;
  // moth wings (canopy)
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(-6, side * 8);
    ctx.rotate(side * (0.5 + flap));
    ctx.fillStyle = 'rgba(196,181,253,0.5)';
    ctx.strokeStyle = 'rgba(139,92,246,0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(-16, side * 22, 34, 15, side * 0.35, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,209,102,0.75)';
    ctx.beginPath(); ctx.arc(-30, side * 28, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // wheels: one front, two rear
  const wheel = (x, y, r) => {
    ctx.fillStyle = '#33304a';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9b896';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const a = t.wheelSpin + i * (Math.PI * 2 / 3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85);
      ctx.stroke();
    }
    ctx.fillStyle = '#e9c46a';
    ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill();
  };
  wheel(-30, -19, 13);
  wheel(-30, 19, 13);
  // wooden hull
  ctx.fillStyle = '#8a5a33';
  ctx.beginPath();
  ctx.moveTo(-44, -17);
  ctx.quadraticCurveTo(6, -24, 40, -9);
  ctx.quadraticCurveTo(50, 0, 40, 9);
  ctx.quadraticCurveTo(6, 24, -44, 17);
  ctx.quadraticCurveTo(-52, 0, -44, -17);
  ctx.fill();
  ctx.fillStyle = '#a8743f';
  ctx.beginPath();
  ctx.moveTo(-42, -13);
  ctx.quadraticCurveTo(6, -19, 37, -7);
  ctx.quadraticCurveTo(45, 0, 37, 7);
  ctx.quadraticCurveTo(6, 19, -42, 13);
  ctx.quadraticCurveTo(-48, 0, -42, -13);
  ctx.fill();
  // plank lines + brass trim
  ctx.strokeStyle = 'rgba(70,44,22,0.55)';
  ctx.lineWidth = 1.6;
  for (const yy of [-8, 0, 8]) {
    ctx.beginPath(); ctx.moveTo(-42, yy); ctx.quadraticCurveTo(0, yy * 1.25, 38, yy * 0.7); ctx.stroke();
  }
  ctx.strokeStyle = '#e9c46a';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(38, -8); ctx.quadraticCurveTo(48, 0, 38, 8); ctx.stroke();
  // cargo: crates and a rolled map
  ctx.fillStyle = '#c98a3d';
  ctx.fillRect(-44, -14, 17, 13);
  ctx.fillStyle = '#a86f2c';
  ctx.fillRect(-44, -14, 17, 4);
  ctx.fillStyle = '#3f7d74';
  ctx.fillRect(-43, 2, 15, 12);
  ctx.fillStyle = '#f2e3c2';
  ctx.save(); ctx.translate(-30, 12); ctx.rotate(0.5); ctx.fillRect(-11, -3, 22, 6); ctx.restore();
  // seat + handlebar
  ctx.fillStyle = '#5c4632';
  ctx.beginPath(); ctx.ellipse(-8, 0, 13, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#44405e';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(34, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(34, -13); ctx.quadraticCurveTo(39, 0, 34, 13); ctx.stroke();
  wheel(38, 0, 12);
  // front lantern
  ctx.fillStyle = '#5c4632';
  ctx.fillRect(40, -5, 8, 10);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(42, -3, 5, 6);
  const lampGlow = ctx.createRadialGradient(45, 0, 2, 45, 0, 34);
  lampGlow.addColorStop(0, 'rgba(255,209,102,0.6)');
  lampGlow.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath(); ctx.arc(45, 0, 34, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (withDriver) {
    // driver sits a little behind the handlebars, above the hull
    const backX = sx - Math.cos(screenAngle) * 7 * s;
    const backY = sy - Math.sin(screenAngle) * 7 * s - 9 * s;
    drawCourier(ctx, G, backX, backY, s * 0.96, true);
  }
}
