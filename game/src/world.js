// world.js — the Vale itself: terrain height, biomes, landmarks, roads,
// beacons, collectibles and route planning. Everything is deterministic:
// the same seed grows the same valley on every load, so the full-screen
// map, the minimap and the ground under your feet always agree.

export const WORLD_W = 4800;
export const WORLD_H = 3600;
export const SQUASH = 0.62; // oblique projection: north-south is foreshortened

// --- deterministic random -------------------------------------------------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- geography -------------------------------------------------------------
// Landmarks pull the eye across the valley; each one is labelled in-world,
// pinned on the minimap and drawn on the full map.
export const LANDMARKS = [
  { id: 'pinewatch', name: 'Pinewatch Town', x: 700, y: 2620, icon: 'town' },
  { id: 'windmills', name: 'Windmill Terraces', x: 1350, y: 1180, icon: 'windmill' },
  { id: 'lake', name: 'Mirror Lake', x: 2120, y: 2420, icon: 'lake' },
  { id: 'meadow', name: 'Ember Meadow', x: 2420, y: 1500, icon: 'flower' },
  { id: 'aqueduct', name: 'Broken Aqueduct', x: 2920, y: 1860, icon: 'arch' },
  { id: 'crystal', name: 'Crystal Hollow', x: 3380, y: 1020, icon: 'crystal' },
  { id: 'sand', name: 'Sand Hollow', x: 3820, y: 2680, icon: 'dune' },
  { id: 'observatory', name: 'Sunspire Observatory', x: 4140, y: 720, icon: 'dome' },
  { id: 'lighthouse', name: 'Gullcry Lighthouse', x: 4480, y: 1780, icon: 'lighthouse' },
  { id: 'pinewood', name: 'Whisper Pinewood', x: 760, y: 820, icon: 'pine' },
];

// The five lantern beacons, lit in quest order. The route zig-zags the
// whole valley on purpose: north to the terraces, back south to the lake,
// east through the crystals, down into the sand, then up the summit.
export const BEACONS = [
  { id: 'windmill-beacon', name: 'Windmill Beacon', x: 1420, y: 1060 },
  { id: 'lake-beacon', name: 'Mirror Lake Beacon', x: 2180, y: 1960 },
  { id: 'crystal-beacon', name: 'Crystal Beacon', x: 3460, y: 1120 },
  { id: 'sand-beacon', name: 'Sand Hollow Beacon', x: 3900, y: 2560 },
  { id: 'summit-beacon', name: 'Sunspire Beacon', x: 4210, y: 640 },
];

export const SHRINE = { x: 830, y: 2500, name: 'Lantern Shrine' };
export const SPAWN = { x: 720, y: 2680 };
export const TRIKE_HOME = { x: 880, y: 2720, angle: -0.4 };

export const LAKE = { x: 2120, y: 2420, rx: 660, ry: 390 };
// The river runs from Crystal Hollow, under the aqueduct, into the lake,
// then out south to the edge of the vale.
export const RIVER = [
  [3380, 1180], [3160, 1520], [2940, 1840], [2720, 2080], [2520, 2260],
  [2380, 2620], [2320, 3000], [2400, 3400], [2460, 3620],
];
export const SEA_SHORE_X = 4560; // the Gullcry sea begins east of here

// Roads: polylines whose shared points form the route graph. The bridge
// road crosses Mirror Lake; the summit switchbacks are the slow, steep
// shortcut, while the lighthouse coast road is long, flat and safe.
export const ROADS = [
  // Pinewatch -> bridge -> aqueduct -> crystal (the east road)
  [[700, 2620], [1080, 2520], [1420, 2440], [1760, 2410], [2120, 2400], [2480, 2400], [2760, 2320], [2920, 2100], [2920, 1860], [3080, 1560], [3260, 1280], [3380, 1080], [3460, 1120]],
  // Pinewatch -> windmill terraces -> pinewood
  [[700, 2620], [860, 2240], [1040, 1880], [1200, 1520], [1350, 1240], [1420, 1060]],
  [[1350, 1240], [1080, 1080], [820, 900], [760, 820]],
  // Windmills -> meadow -> lake beacon (north shore path)
  [[1350, 1240], [1680, 1320], [2050, 1400], [2420, 1500], [2380, 1740], [2180, 1960]],
  // Meadow -> aqueduct
  [[2420, 1500], [2680, 1640], [2920, 1860]],
  // Crystal -> summit switchbacks (steep shortcut)
  [[3460, 1120], [3680, 1180], [3860, 1020], [3820, 860], [3980, 760], [4140, 720], [4210, 640]],
  // Aqueduct -> sand hollow -> lighthouse coast road (long and flat)
  [[2920, 1860], [3220, 2140], [3520, 2400], [3820, 2620], [3900, 2560]],
  [[3820, 2620], [4080, 2380], [4300, 2080], [4440, 1880], [4480, 1780]],
  // Lighthouse -> observatory cliff path (the safe way up)
  [[4480, 1780], [4420, 1400], [4340, 1040], [4240, 820], [4140, 720]],
  // Sand hollow -> summit south face (very steep, trike crawls)
  [[3900, 2560], [3980, 2100], [4040, 1600], [4080, 1120], [4140, 720]],
  // Pinewatch shrine spur + lake south shore trail
  [[700, 2620], [830, 2500], [1080, 2520]],
  [[1420, 2440], [1560, 2780], [1960, 2920], [2380, 2880], [2760, 2620], [2760, 2320]],
];

const HILLS = [
  { x: 4210, y: 620, h: 300, r: 780 },   // Sunspire summit
  { x: 4480, y: 1780, h: 90, r: 420 },   // lighthouse cliff
  { x: 3380, y: 980, h: 130, r: 620 },   // crystal hills
  { x: 1350, y: 1120, h: 95, r: 560 },   // windmill terraces
  { x: 760, y: 800, h: 110, r: 640 },    // pinewood ridge
  { x: 2920, y: 1860, h: 55, r: 480 },   // aqueduct rise
  { x: 3820, y: 2680, h: 34, r: 620 },   // sand dunes
  { x: 700, y: 2620, h: 26, r: 520 },    // town knoll
];

export function elevationAt(x, y) {
  let e = 14 + 9 * Math.sin(x * 0.0016 + 1.7) * Math.cos(y * 0.0019)
        + 6 * Math.sin((x + y) * 0.0031);
  for (const hill of HILLS) {
    const dx = x - hill.x, dy = y - hill.y;
    const d2 = (dx * dx + dy * dy) / (hill.r * hill.r);
    if (d2 < 4) e += hill.h * Math.exp(-d2 * 1.35);
  }
  // The lake bed dips below the waterline.
  const lx = (x - LAKE.x) / LAKE.rx, ly = (y - LAKE.y) / LAKE.ry;
  const ld = lx * lx + ly * ly;
  if (ld < 1.6) e -= 46 * Math.exp(-ld * 1.8);
  if (x > SEA_SHORE_X - 160) e -= (x - (SEA_SHORE_X - 160)) * 0.16;
  return e;
}

export function slopeAt(x, y) {
  const d = 26;
  const gx = (elevationAt(x + d, y) - elevationAt(x - d, y)) / (2 * d);
  const gy = (elevationAt(x, y + d) - elevationAt(x, y - d)) / (2 * d);
  return Math.hypot(gx, gy);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const len2 = vx * vx + vy * vy || 1;
  let t = ((px - ax) * vx + (py - ay) * vy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + vx * t, cy = ay + vy * t;
  return Math.hypot(px - cx, py - cy);
}

export function distToRoads(x, y) {
  let best = Infinity;
  for (const road of ROADS) {
    for (let i = 0; i + 1 < road.length; i++) {
      const d = distToSegment(x, y, road[i][0], road[i][1], road[i + 1][0], road[i + 1][1]);
      if (d < best) best = d;
    }
  }
  return best;
}

export function distToRiver(x, y) {
  let best = Infinity;
  for (let i = 0; i + 1 < RIVER.length; i++) {
    const d = distToSegment(x, y, RIVER[i][0], RIVER[i][1], RIVER[i + 1][0], RIVER[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}

// The bridge deck: the east road's straight run across the lake.
export function onBridge(x, y) {
  return x > 1500 && x < 2740 && Math.abs(y - 2405) < 78;
}

export function isWater(x, y) {
  const lx = (x - LAKE.x) / LAKE.rx, ly = (y - LAKE.y) / LAKE.ry;
  if (lx * lx + ly * ly < 0.94) return true;
  if (x > SEA_SHORE_X + 30 * Math.sin(y * 0.004)) return true;
  if (distToRiver(x, y) < 46) return true;
  return false;
}

// Dry feet: water blocks you unless a road ford or the bridge carries you.
export function isWalkable(x, y) {
  if (x < 70 || x > WORLD_W - 70 || y < 70 || y > WORLD_H - 70) return false;
  if (!isWater(x, y)) return true;
  return onBridge(x, y) || distToRoads(x, y) < 58;
}

export function biomeAt(x, y) {
  const e = elevationAt(x, y);
  const lx = (x - LAKE.x) / (LAKE.rx + 90), ly = (y - LAKE.y) / (LAKE.ry + 90);
  if (lx * lx + ly * ly < 1 || x > SEA_SHORE_X - 130) return 'sand';
  const dx = x - 3820, dy = y - 2680;
  if (dx * dx / (760 * 760) + dy * dy / (560 * 560) < 1) return 'desert';
  if (e > 205) return 'snow';
  if (e > 105) return 'rock';
  const mx = x - 2420, my = y - 1500;
  if (mx * mx / (640 * 640) + my * my / (440 * 440) < 1) return 'meadow';
  const fx = x - 760, fy = y - 820;
  if (fx * fx / (700 * 700) + fy * fy / (560 * 560) < 1) return 'forest-floor';
  return 'grass';
}

// --- route graph (Dijkstra over road points) --------------------------------
const graphNodes = [];
const graphEdges = [];
{
  const index = new Map();
  const nodeFor = (x, y) => {
    const key = x + ',' + y;
    if (!index.has(key)) {
      index.set(key, graphNodes.length);
      graphNodes.push({ x, y });
      graphEdges.push([]);
    }
    return index.get(key);
  };
  for (const road of ROADS) {
    for (let i = 0; i + 1 < road.length; i++) {
      const a = nodeFor(road[i][0], road[i][1]);
      const b = nodeFor(road[i + 1][0], road[i + 1][1]);
      // Steep edges cost more: the planner prefers the flat coast road
      // over the summit face, exactly the choice the player weighs too.
      const mx = (road[i][0] + road[i + 1][0]) / 2;
      const my = (road[i][1] + road[i + 1][1]) / 2;
      const cost = Math.hypot(road[i + 1][0] - road[i][0], road[i + 1][1] - road[i][1])
        * (1 + slopeAt(mx, my) * 2.4);
      graphEdges[a].push({ to: b, cost });
      graphEdges[b].push({ to: a, cost });
    }
  }
}

function nearestNode(x, y) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < graphNodes.length; i++) {
    const d = Math.hypot(graphNodes[i].x - x, graphNodes[i].y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// planRoute: the dashed line on the minimap and the dotted trail in the
// world. Off-road legs go straight; on-road legs follow the road graph.
export function planRoute(fromX, fromY, toX, toY) {
  const start = nearestNode(fromX, fromY);
  const goal = nearestNode(toX, toY);
  const dist = new Array(graphNodes.length).fill(Infinity);
  const prev = new Array(graphNodes.length).fill(-1);
  const done = new Array(graphNodes.length).fill(false);
  dist[start] = 0;
  for (;;) {
    let u = -1, best = Infinity;
    for (let i = 0; i < dist.length; i++) {
      if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
    }
    if (u === -1 || u === goal) break;
    done[u] = true;
    for (const edge of graphEdges[u]) {
      const nd = dist[u] + edge.cost;
      if (nd < dist[edge.to]) { dist[edge.to] = nd; prev[edge.to] = u; }
    }
  }
  const points = [{ x: fromX, y: fromY }];
  const chain = [];
  for (let u = goal; u !== -1; u = prev[u]) chain.push(graphNodes[u]);
  chain.reverse();
  for (const node of chain) points.push({ x: node.x, y: node.y });
  points.push({ x: toX, y: toY });
  return points;
}

// --- placed things ----------------------------------------------------------
// Pinewatch houses ring the town green; a few outlying farms and tents.
export const HOUSES = [
  { x: 560, y: 2520, w: 120, roof: '#b6543a', wall: '#f2e3c2' },
  { x: 700, y: 2460, w: 104, roof: '#8a4a6b', wall: '#f6ead0' },
  { x: 560, y: 2740, w: 132, roof: '#3f7d74', wall: '#efe0bd' },
  { x: 700, y: 2820, w: 112, roof: '#b6543a', wall: '#f2e3c2' },
  { x: 880, y: 2820, w: 96, roof: '#c98a3d', wall: '#f6ead0' },
  { x: 470, y: 2630, w: 92, roof: '#7a5a8c', wall: '#efe0bd' },
  { x: 1180, y: 1660, w: 100, roof: '#b6543a', wall: '#f2e3c2' }, // terrace farm
  { x: 2480, y: 1620, w: 92, roof: '#3f7d74', wall: '#f6ead0' },  // meadow cottage
  { x: 3260, y: 1280, w: 96, roof: '#5a6e8c', wall: '#e8e2d2' },  // crystal hut
  { x: 3680, y: 2820, w: 90, roof: '#c98a3d', wall: '#f2e3c2' },  // sand camp house
];

export const WINDMILLS = [
  { x: 1260, y: 1120, s: 1.15 },
  { x: 1470, y: 1280, s: 0.95 },
  { x: 1180, y: 1340, s: 0.8 },
];

export const TENTS = [
  { x: 3720, y: 2560, c: '#d97b4f' }, { x: 3960, y: 2780, c: '#3f7d74' },
  { x: 3600, y: 2760, c: '#c9a13d' }, { x: 2300, y: 1380, c: '#8a4a6b' },
];

// Star-seeds: 64 glinting collectibles strung along roads and viewpoints,
// so choosing the scenic route literally pays.
export const STAR_SEEDS = (() => {
  const rng = mulberry32(20261224);
  const seeds = [];
  for (const road of ROADS) {
    for (let i = 0; i + 1 < road.length; i++) {
      const [ax, ay] = road[i], [bx, by] = road[i + 1];
      const len = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(1, Math.floor(len / 215));
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 1);
        seeds.push({
          x: ax + (bx - ax) * t + (rng() - 0.5) * 120,
          y: ay + (by - ay) * t + (rng() - 0.5) * 120,
        });
      }
    }
  }
  return seeds.filter((s) => !isWater(s.x, s.y)).slice(0, 72);
})();

// Scenery scatter, grown once from the seed: pines crowd the north-west,
// palms dot the sand, crystals cluster in the hollow, flowers fleck the
// meadow, and lantern posts mark every road for the ride home at dusk.
export function growScenery() {
  const rng = mulberry32(987654321);
  const trees = [], rocks = [], crystals = [], flowers = [], posts = [];
  const clearOf = (x, y, roadGap) =>
    !isWater(x, y) && distToRoads(x, y) > roadGap
    && LANDMARKS.every((l) => Math.hypot(l.x - x, l.y - y) > 150)
    && BEACONS.every((b) => Math.hypot(b.x - x, b.y - y) > 110)
    && HOUSES.every((h) => Math.hypot(h.x - x, h.y - y) > 120);

  for (let i = 0; i < 2600 && trees.length < 620; i++) {
    // Bias the forest to the pinewood and the northern hills.
    const northBias = rng();
    const x = 120 + rng() * (WORLD_W - 240);
    const y = northBias < 0.55
      ? 120 + rng() * 1500
      : 120 + rng() * (WORLD_H - 240);
    const biome = biomeAt(x, y);
    if (biome === 'snow' || biome === 'desert' || biome === 'sand') continue;
    const density = biome === 'forest-floor' ? 0.95 : biome === 'rock' ? 0.3 : 0.42;
    if (rng() > density || !clearOf(x, y, 64)) continue;
    trees.push({ x, y, s: 0.75 + rng() * 0.8, hue: rng(), pine: biome !== 'meadow' });
  }
  // Palms around the sand hollow and the lake's south shore.
  for (let i = 0; i < 90; i++) {
    const cx = i < 55 ? 3820 : 2120, cy = i < 55 ? 2680 : 2420;
    const x = cx + (rng() - 0.5) * 1250, y = cy + (rng() - 0.5) * 820;
    if (isWater(x, y) || !clearOf(x, y, 70)) continue;
    trees.push({ x, y, s: 0.8 + rng() * 0.5, hue: rng(), palm: true });
  }
  for (let i = 0; i < 240 && rocks.length < 130; i++) {
    const x = 120 + rng() * (WORLD_W - 240), y = 120 + rng() * (WORLD_H - 240);
    if (!clearOf(x, y, 56)) continue;
    rocks.push({ x, y, s: 0.5 + rng() * 1.1, rot: rng() * 6.28 });
  }
  for (let i = 0; i < 130 && crystals.length < 64; i++) {
    const x = 3380 + (rng() - 0.5) * 1050, y = 1020 + (rng() - 0.5) * 760;
    if (!clearOf(x, y, 60)) continue;
    crystals.push({ x, y, s: 0.6 + rng() * 1.3, hue: rng() });
  }
  for (let i = 0; i < 900 && flowers.length < 420; i++) {
    const inMeadow = rng() < 0.7;
    const x = inMeadow ? 2420 + (rng() - 0.5) * 1250 : 120 + rng() * (WORLD_W - 240);
    const y = inMeadow ? 1500 + (rng() - 0.5) * 860 : 120 + rng() * (WORLD_H - 240);
    if (isWater(x, y) || distToRoads(x, y) < 40) continue;
    flowers.push({ x, y, c: ['#ff8fb2', '#ffd166', '#c39bff', '#ff7b6b', '#ffffff'][Math.floor(rng() * 5)] });
  }
  for (const road of ROADS) {
    for (let i = 0; i + 1 < road.length; i++) {
      const [ax, ay] = road[i], [bx, by] = road[i + 1];
      const len = Math.hypot(bx - ax, by - ay);
      const steps = Math.floor(len / 360);
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 1);
        const nx = -(by - ay) / len, ny = (bx - ax) / len;
        const side = (s % 2 === 0 ? 1 : -1) * 52;
        const x = ax + (bx - ax) * t + nx * side;
        const y = ay + (by - ay) * t + ny * side;
        if (!isWater(x, y)) posts.push({ x, y });
      }
    }
  }
  return { trees, rocks, crystals, flowers, posts };
}

// Solid circles the courier and trike bump into.
export function solidCircles(scenery) {
  const solids = [];
  for (const h of HOUSES) solids.push({ x: h.x, y: h.y, r: h.w * 0.52 });
  for (const w of WINDMILLS) solids.push({ x: w.x, y: w.y, r: 46 });
  for (const b of BEACONS) solids.push({ x: b.x, y: b.y, r: 40 });
  solids.push({ x: 4480, y: 1780, r: 58 });  // lighthouse
  solids.push({ x: 4140, y: 720, r: 86 });   // observatory
  solids.push({ x: SHRINE.x, y: SHRINE.y, r: 44 });
  for (const t of scenery.trees) solids.push({ x: t.x, y: t.y, r: 15 * t.s });
  for (const c of scenery.crystals) solids.push({ x: c.x, y: c.y, r: 20 * c.s });
  return solids;
}
