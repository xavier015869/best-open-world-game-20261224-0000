// main.js — boot and the heartbeat. Builds the shared game state, wires
// input, audio, quests, wildlife and rendering together, runs the frame
// loop with a smoothed look-ahead camera, and routes clicks between the
// HUD buttons, the minimap, the full map and the world itself.

import {
  SPAWN, SQUASH, TRIKE_HOME, elevationAt, growScenery, planRoute, solidCircles,
} from './world.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  createPlayer, enterVehicle, exitVehicle, nearTrike,
  updatePlayerOnFoot, updateVehicleDriving,
} from './player.js';
import { createQuest, currentObjective, updateQuest } from './quests.js';
import { createWildlife, updateWildlife } from './wildlife.js';
import { drawWorld } from './render.js';
import {
  drawHelpOverlay, drawHud, drawPauseScreen, drawTitleScreen,
  drawWinScreen, minimapRect, minimapToWorld,
} from './hud.js';
import { drawFullMapScreen, fullMapToWorld } from './map-screen.js';
import { applyShotStaging } from './shots.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const scenery = growScenery();

const G = {
  canvas, ctx,
  W: 1280, H: 720,
  time: 0,
  dayT: 0.6,       // 0.52 afternoon -> 0.94 deep dusk, then dawn returns
  dayDir: 1,
  dusk: 0,
  mode: 'title',   // title | play | pause | win
  mapOpen: false,
  helpOpen: false,
  cam: { x: SPAWN.x, y: SPAWN.y, zoom: 0.92 },
  camOverride: null,
  player: createPlayer(SPAWN, TRIKE_HOME),
  quest: createQuest(),
  wildlife: createWildlife(),
  scenery,
  solids: solidCircles(scenery),
  audio: createAudio(),
  input: null,
  particles: [],
  clouds: [],
  buttons: [],
  route: null,
  wayRoute: null,
  routeDirty: true,
  routeTimer: 0,
  waypoint: null,
  toastText: '',
  toastUntil: 0,
  shake: 0,
  hopOffHintShown: false,
  winAt: 0,
  shot: null,
};

for (let i = 0; i < 9; i++) {
  G.clouds.push({
    x: (i * 613) % 4800,
    y: 300 + ((i * 389) % 2600),
    r: 190 + (i % 4) * 70,
    speed: 14 + (i % 3) * 7,
  });
}

// Oblique projection: east-west true, north-south squashed, elevation
// lifting the ground toward the horizon.
G.project = (x, y, extraElev = 0) => ({
  x: G.W / 2 + (x - G.cam.x) * G.cam.zoom,
  y: G.H * 0.54 + (y - G.cam.y) * G.cam.zoom * SQUASH
    - (elevationAt(x, y) + extraElev) * G.cam.zoom * 0.55,
});

G.screenToWorld = (mx, my) => ({
  x: G.cam.x + (mx - G.W / 2) / G.cam.zoom,
  y: G.cam.y + (my - G.H * 0.54) / (G.cam.zoom * SQUASH)
    + elevationAt(G.player.x, G.player.y) * 0.55 / SQUASH,
});

G.toast = (text, seconds = 3) => {
  G.toastText = text;
  G.toastUntil = G.time + seconds;
};

G.spawnDust = (x, y, count, strength) => {
  for (let i = 0; i < count; i++) {
    G.particles.push({
      x: x + (Math.random() - 0.5) * 26,
      y: y + (Math.random() - 0.5) * 14,
      z: 8, vz: 14 + Math.random() * 22 * strength,
      vx: (Math.random() - 0.5) * 36, vy: (Math.random() - 0.5) * 20,
      life: 0.7 + Math.random() * 0.5, maxLife: 1.1,
      color: '#d9c49a', size: 5 + Math.random() * 7 * strength,
      alpha: 0.5, grow: true,
    });
  }
};

G.burst = (x, y, color, count) => {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 40 + Math.random() * 190;
    G.particles.push({
      x, y, z: 46 + Math.random() * 60,
      vz: 60 + Math.random() * 150,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed * 0.6,
      life: 0.8 + Math.random() * 0.9, maxLife: 1.6,
      color, size: 3 + Math.random() * 4.5, alpha: 0.95,
    });
  }
};

G.updateRoutes = () => {
  const objective = currentObjective(G);
  G.route = objective.kind === 'done'
    ? null
    : planRoute(G.player.x, G.player.y, objective.x, objective.y);
  G.wayRoute = G.waypoint
    ? planRoute(G.player.x, G.player.y, G.waypoint.x, G.waypoint.y)
    : null;
  G.routeDirty = false;
};

G.snapCamera = () => {
  if (G.camOverride) {
    G.cam.x = G.camOverride.x;
    G.cam.y = G.camOverride.y;
    G.cam.zoom = G.camOverride.zoom;
  } else {
    G.cam.x = G.player.x;
    G.cam.y = G.player.y;
  }
};

function resetCrossing() {
  G.player = createPlayer(SPAWN, TRIKE_HOME);
  G.quest = createQuest();
  G.wildlife = createWildlife();
  G.waypoint = null;
  G.particles.length = 0;
  G.mapOpen = false;
  G.helpOpen = false;
  G.camOverride = null;
  G.dayT = 0.6;
  G.dayDir = 1;
  G.hopOffHintShown = false;
  G.routeDirty = true;
  G.snapCamera();
  G.updateRoutes();
}

function startCrossing() {
  resetCrossing();
  G.mode = 'play';
  G.toast('Take the flame-core from the shrine, east of the green.', 4.5);
}

function setWaypoint(x, y) {
  G.waypoint = {
    x: Math.max(80, Math.min(4720, x)),
    y: Math.max(80, Math.min(3520, y)),
  };
  G.routeDirty = true;
  G.updateRoutes();
  G.audio.waypointPing();
  const dist = Math.round(Math.hypot(G.player.x - x, G.player.y - y) / 10);
  G.toast(`Waypoint set — ${dist} m by road. Right-click the map to clear.`, 2.6);
}

function handlePress(code) {
  G.audio.unlock();
  if (G.mode === 'title') {
    if (code === 'Enter' || code === 'Space') startCrossing();
    return;
  }
  if (G.mode === 'win') {
    if (code === 'Enter' || code === 'Space') G.mode = 'play';
    if (code === 'KeyR') startCrossing();
    return;
  }
  if (code === 'KeyH') { G.helpOpen = !G.helpOpen; return; }
  if (G.helpOpen) {
    if (code === 'Escape' || code === 'KeyP') G.helpOpen = false;
    return;
  }
  if (code === 'KeyM' || code === 'Tab') {
    if (G.mode === 'play') G.mapOpen = !G.mapOpen;
    return;
  }
  if (code === 'Escape' || code === 'KeyP') {
    if (G.mapOpen) G.mapOpen = false;
    else G.mode = G.mode === 'pause' ? 'play' : 'pause';
    return;
  }
  if (G.mode !== 'play' || G.mapOpen) return;
  if (code === 'KeyE') {
    if (G.player.mode === 'ride') exitVehicle(G);
    else if (nearTrike(G)) enterVehicle(G);
  }
  if (code === 'KeyR') startCrossing();
}

function handleClick(mx, my, button) {
  G.audio.unlock();
  for (const btn of G.buttons) {
    if (mx >= btn.x && mx <= btn.x + btn.w && my >= btn.y && my <= btn.y + btn.h) {
      G.audio.click();
      if (btn.id === 'start' || btn.id === 'restart') startCrossing();
      else if (btn.id === 'resume') G.mode = 'play';
      else if (btn.id === 'continue') G.mode = 'play';
      else if (btn.id === 'mute') G.audio.toggleMute();
      else if (btn.id === 'map' && G.mode === 'play') G.mapOpen = !G.mapOpen;
      return;
    }
  }
  if (G.mode !== 'play') return;
  if (button === 2) {
    if (G.waypoint) { G.waypoint = null; G.routeDirty = true; G.updateRoutes(); }
    return;
  }
  if (G.mapOpen) {
    const world = fullMapToWorld(G, mx, my);
    if (world) setWaypoint(world.x, world.y);
    return;
  }
  const r = minimapRect(G);
  if (mx >= r.x - 4 && mx <= r.x + r.w + 4 && my >= r.y - 4 && my <= r.y + r.h + 4) {
    const world = minimapToWorld(G, mx, my);
    setWaypoint(world.x, world.y);
  }
}

G.input = createInput(canvas, handlePress, handleClick);

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  G.W = window.innerWidth;
  G.H = window.innerHeight;
  canvas.width = Math.round(G.W * dpr);
  canvas.height = Math.round(G.H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function updateCamera(dt) {
  if (G.camOverride) { G.snapCamera(); return; }
  const p = G.player;
  let lookX = 0, lookY = 0, zoomTarget = 0.92;
  if (p.mode === 'ride') {
    lookX = Math.cos(p.trike.angle) * p.trike.speed * 0.42;
    lookY = Math.sin(p.trike.angle) * p.trike.speed * 0.42;
    zoomTarget = Math.max(0.72, 0.92 - Math.abs(p.trike.speed) * 0.00038);
  } else {
    lookX = p.vx * 0.34;
    lookY = p.vy * 0.34;
  }
  const follow = 1 - Math.exp(-dt * 3.6);
  G.cam.x += (p.x + lookX - G.cam.x) * follow;
  G.cam.y += (p.y + lookY - G.cam.y) * follow;
  G.cam.zoom += (zoomTarget - G.cam.zoom) * (1 - Math.exp(-dt * 2.2));
}

function updateParticles(dt) {
  for (let i = G.particles.length - 1; i >= 0; i--) {
    const particle = G.particles[i];
    particle.life -= dt;
    if (particle.life <= 0) { G.particles.splice(i, 1); continue; }
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += (particle.vz || 0) * dt;
    particle.vz = (particle.vz || 0) - 130 * dt;
    if (particle.z < 4) { particle.z = 4; particle.vz = 0; }
    particle.vx *= 1 - dt * 1.6;
    particle.vy *= 1 - dt * 1.6;
  }
}

function updateWorld(dt) {
  G.time += dt;
  // The long golden hour: afternoon slides into dusk over minutes, the
  // beacons take over the lighting, then dawn slowly returns.
  G.dayT += (dt / 560) * G.dayDir;
  if (G.dayT > 0.94) { G.dayT = 0.94; G.dayDir = -1; }
  if (G.dayT < 0.52) { G.dayT = 0.52; G.dayDir = 1; }
  G.dusk = Math.max(0, Math.min(1, (G.dayT - 0.66) / 0.22));
  G.shake = Math.max(0, G.shake - dt * 14);
  for (const cloud of G.clouds) {
    cloud.x += cloud.speed * dt;
    if (cloud.x - cloud.r > 5000) cloud.x = -cloud.r;
  }
  updateParticles(dt);

  if (G.mode === 'play' && !G.mapOpen && !G.helpOpen && !G.shot) {
    if (G.player.mode === 'ride') updateVehicleDriving(G, dt);
    else updatePlayerOnFoot(G, dt);
    updateQuest(G, dt);
    updateWildlife(G, dt);
  }
  if (G.shot === 'vehicle' && Math.random() < dt * 30) {
    const t = G.player.trike;
    G.spawnDust(t.x - 56, t.y + (Math.random() - 0.5) * 30, 1, 0.9);
  }
  G.routeTimer -= dt;
  if (G.routeDirty || G.routeTimer <= 0) {
    G.updateRoutes();
    G.routeTimer = 0.7;
  }
  updateCamera(dt);
  const engine01 = G.player.mode === 'ride' ? Math.abs(G.player.trike.speed) / 545 : 0;
  const wind01 = Math.min(1, elevationAt(G.player.x, G.player.y) / 260)
    + (G.player.speedNow || 0) / 900;
  G.audio.updateAmbience(engine01, Math.min(1, wind01));
}

function drawFrame() {
  drawWorld(ctx, G);
  if (G.mode === 'title') {
    drawTitleScreen(ctx, G);
  } else if (G.mapOpen) {
    G.buttons = [];
    drawFullMapScreen(ctx, G);
  } else {
    drawHud(ctx, G);
    if (G.helpOpen) drawHelpOverlay(ctx, G);
    if (G.mode === 'pause') drawPauseScreen(ctx, G);
    if (G.mode === 'win') drawWinScreen(ctx, G);
  }
}

let lastTimestamp = performance.now();
function frameLoop(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  updateWorld(dt);
  drawFrame();
  requestAnimationFrame(frameLoop);
}

// Boot: title over the golden-hour cover vista, or a staged screenshot.
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot && ['cover', 'map', 'vehicle', 'summit'].includes(shot)) {
  G.shot = shot;
  applyShotStaging(G, shot);
  G.dusk = Math.max(0, Math.min(1, (G.dayT - 0.66) / 0.22));
} else {
  applyShotStaging(G, 'cover');
  G.mode = 'title';
  G.dusk = Math.max(0, Math.min(1, (G.dayT - 0.66) / 0.22));
}
window.__valeGame = G;
requestAnimationFrame(frameLoop);
