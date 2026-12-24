// quests.js — the lantern chain, the task that crosses the whole vale.
// Stage 0: take the flame-core from the Pinewatch shrine. Stages 1-5:
// carry it to each beacon in turn and stand in its ring while the old
// lantern catches. Stage 6: all five lit — the valley glows, free roam.
// Star-seeds scattered along the roads are the optional score.

import { BEACONS, SHRINE, STAR_SEEDS } from './world.js';

export function createQuest() {
  return {
    stage: 0,               // 0 fetch core, 1..5 beacons, 6 done
    lit: [false, false, false, false, false],
    channel: 0,             // 0..1 while lighting a beacon
    seedsTaken: new Set(),
    seedCombo: 0,
    seedComboTimer: 0,
    startedAt: 0,
    finishedIn: null,
  };
}

// The current objective: where the beam of light stands and what the
// quest panel says. Distance is measured by the HUD.
export function currentObjective(G) {
  const q = G.quest;
  if (q.stage === 0) {
    return {
      x: SHRINE.x, y: SHRINE.y, kind: 'shrine',
      title: 'Take the Flame-Core',
      detail: 'The Lantern Shrine, east of Pinewatch green',
      step: 'QUEST — THE NINE LANTERNS',
    };
  }
  if (q.stage <= 5) {
    const beacon = BEACONS[q.stage - 1];
    const hints = [
      'North past the terraces — or cut through the pinewood',
      'South to the lake’s north shore, past Ember Meadow',
      'East under the aqueduct, into Crystal Hollow',
      'South-east into the dunes — the coast road is kinder',
      'The summit. Switchbacks are steep; the cliff path is safe',
    ];
    return {
      x: beacon.x, y: beacon.y, kind: 'beacon', beaconIndex: q.stage - 1,
      title: `Light the ${beacon.name}`,
      detail: hints[q.stage - 1],
      step: `QUEST ${q.stage} OF 5 — BEACONS LIT ${q.lit.filter(Boolean).length}/5`,
    };
  }
  return {
    x: G.player.x, y: G.player.y, kind: 'done',
    title: 'The Vale Glows Again',
    detail: 'Free roam — hunt the remaining star-seeds',
    step: 'QUEST COMPLETE — 5/5 BEACONS',
  };
}

export function updateQuest(G, dt) {
  const q = G.quest;
  const p = G.player;
  if (q.seedComboTimer > 0) {
    q.seedComboTimer -= dt;
    if (q.seedComboTimer <= 0) q.seedCombo = 0;
  }
  collectStarSeeds(G);

  const objective = currentObjective(G);
  const dist = Math.hypot(p.x - objective.x, p.y - objective.y);

  if (q.stage === 0 && dist < 86) {
    q.stage = 1;
    q.startedAt = G.time;
    G.audio.corePickup();
    G.burst(objective.x, objective.y - 30, '#ffd166', 42);
    G.toast('Flame-core taken! First beacon: the Windmill Terraces, north.', 4);
    G.routeDirty = true;
    return;
  }

  if (q.stage >= 1 && q.stage <= 5) {
    const index = q.stage - 1;
    if (dist < 118 && p.mode === 'foot') {
      // Standing in the ring: the lantern drinks the flame.
      q.channel = Math.min(1, q.channel + dt / 1.35);
      if (Math.random() < dt * 22) {
        G.burst(objective.x + (Math.random() - 0.5) * 70,
          objective.y - 60 - Math.random() * 90, '#ffd166', 2);
      }
      if (q.channel >= 1) lightBeacon(G, index);
    } else {
      if (dist < 118 && p.mode === 'ride' && !G.hopOffHintShown) {
        G.hopOffHintShown = true;
        G.toast('Hop off with E to light the beacon on foot.', 3);
      }
      q.channel = Math.max(0, q.channel - dt * 0.8);
    }
  }
}

function lightBeacon(G, index) {
  const q = G.quest;
  const beacon = BEACONS[index];
  q.lit[index] = true;
  q.channel = 0;
  q.stage += 1;
  G.hopOffHintShown = false;
  G.audio.beaconChord();
  G.burst(beacon.x, beacon.y - 90, '#ffd166', 90);
  G.burst(beacon.x, beacon.y - 40, '#fff3c4', 50);
  G.shake = Math.max(G.shake, 5);
  G.routeDirty = true;
  if (q.stage > 5) {
    q.finishedIn = G.time - q.startedAt;
    G.audio.winFanfare();
    G.mode = 'win';
    G.winAt = G.time;
  } else {
    const next = BEACONS[q.stage - 1];
    G.toast(`${beacon.name} lit! (${index + 1}/5) Next: the ${next.name}.`, 4.2);
  }
}

function collectStarSeeds(G) {
  const q = G.quest;
  const p = G.player;
  const reach = p.mode === 'ride' ? 74 : 56;
  for (let i = 0; i < STAR_SEEDS.length; i++) {
    if (q.seedsTaken.has(i)) continue;
    const seed = STAR_SEEDS[i];
    if (Math.abs(seed.x - p.x) > reach || Math.abs(seed.y - p.y) > reach) continue;
    if (Math.hypot(seed.x - p.x, seed.y - p.y) < reach) {
      q.seedsTaken.add(i);
      q.seedCombo += 1;
      q.seedComboTimer = 4;
      G.audio.seedChime(q.seedCombo);
      G.burst(seed.x, seed.y - 24, '#ffe29a', 14);
      if (q.seedsTaken.size % 10 === 0) {
        G.toast(`${q.seedsTaken.size} star-seeds gathered — the vale thanks you.`, 2.6);
      }
    }
  }
}

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
