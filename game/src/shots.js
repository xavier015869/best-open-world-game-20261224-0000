// shots.js — deterministic staging for the four hand-in screenshots.
// Each shot places the real game state (courier, trike, quest progress,
// time of day, camera) at a moment worth photographing; nothing is drawn
// specially for the camera. Open the game with ?shot=cover|map|vehicle|
// summit to see exactly the frame that was captured.

export function applyShotStaging(G, shot) {
  const p = G.player;
  G.mode = 'play';
  G.mapOpen = false;
  G.helpOpen = false;
  G.waypoint = null;
  G.time = 42;
  G.particles.length = 0;
  const takeSeeds = (count) => {
    G.quest.seedsTaken = new Set(Array.from({ length: count }, (_, i) => i));
  };
  const setQuest = (stage, litCount) => {
    G.quest.stage = stage;
    G.quest.lit = [0, 1, 2, 3, 4].map((i) => i < litCount);
    G.quest.startedAt = G.time - 214;
    G.quest.channel = 0;
  };
  // A couple of villagers and birds placed where the camera will see them.
  G.wildlife.villagers[0].x = 1010; G.wildlife.villagers[0].y = 2490;
  G.wildlife.villagers[0].talkUntil = 0;
  G.wildlife.birds.forEach((bird, i) => {
    bird.x = 900 + i * 130;
    bird.y = 1500 + (i % 4) * 130;
  });

  if (shot === 'cover') {
    // Golden hour on the east road: Pinewatch behind, Mirror Lake and
    // its bridge ahead, the lake beacon's beam standing over the water,
    // trike parked beside the courier, route dashed across the minimap.
    p.mode = 'foot';
    p.x = 1280; p.y = 2350; p.faceAngle = -0.32; p.moving = true; p.walkPhase = 2.1;
    p.trike.x = 1410; p.trike.y = 2435; p.trike.angle = -0.18; p.trike.speed = 0;
    setQuest(2, 1);
    takeSeeds(14);
    G.dayT = 0.71;
    G.camOverride = { x: 1680, y: 2030, zoom: 0.63 };
  } else if (shot === 'map') {
    // The full parchment map mid-quest: two beacons lit, the golden
    // route bending east to Crystal Hollow, a cyan waypoint route
    // plotted all the way to the observatory.
    p.mode = 'foot';
    p.x = 2380; p.y = 2400; p.faceAngle = 0;
    p.trike.x = 1720; p.trike.y = 2445; p.trike.angle = 0.05; p.trike.speed = 0;
    setQuest(3, 2);
    takeSeeds(23);
    G.dayT = 0.68;
    G.waypoint = { x: 4140, y: 720 };
    G.mapOpen = true;
    G.camOverride = { x: 2120, y: 2350, zoom: 0.8 };
  } else if (shot === 'vehicle') {
    // Flat out across the Mirror Lake bridge at dusk, headlamp lit,
    // dust off the wheels, speedometer up, beacon beam ahead.
    p.mode = 'ride';
    p.trike.x = 1860; p.trike.y = 2402; p.trike.angle = -0.03; p.trike.speed = 462;
    p.x = p.trike.x; p.y = p.trike.y; p.faceAngle = -0.03; p.moving = true;
    setQuest(2, 1);
    takeSeeds(17);
    G.dayT = 0.81;
    G.camOverride = { x: 2240, y: 2290, zoom: 0.85 };
    for (let i = 0; i < 26; i++) {
      G.spawnDust(1860 - 60 - i * 13, 2402 + Math.sin(i * 2.3) * 22, 1, 0.9);
    }
  } else if (shot === 'summit') {
    // Dusk on the Sunspire: four beacons lit across the valley below,
    // the observatory dome and the final dark beacon ahead, the
    // lighthouse coast far below to the east.
    p.mode = 'foot';
    p.x = 4040; p.y = 860; p.faceAngle = -0.72; p.moving = true; p.walkPhase = 4.2;
    p.trike.x = 3920; p.trike.y = 960; p.trike.angle = -0.55; p.trike.speed = 0;
    setQuest(5, 4);
    takeSeeds(41);
    G.dayT = 0.88;
    G.camOverride = { x: 3780, y: 830, zoom: 0.6 };
  }
  G.routeDirty = true;
  G.updateRoutes();
  G.snapCamera();
}
