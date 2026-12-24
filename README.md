# Vale of Nine Lanterns

[![Competition](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/c/best-open-world-game-20261224-0000)
[![Rank](https://make.fun/badge/best-open-world-game-20261224-0000/xavier015869/best-open-world-game-20261224-0000/rank.svg)](https://make.fun/c/best-open-world-game-20261224-0000)
[![Reward](https://make.fun/badge/best-open-world-game-20261224-0000/xavier015869/best-open-world-game-20261224-0000/reward.svg)](https://make.fun/c/best-open-world-game-20261224-0000)

An original open-world crossing in a single static web page. Five lantern
beacons have gone dark across the vale; you are the courier who carries the
flame-core from Pinewatch Town to relight them — on foot with a sprint and a
streaming scarf, or flat-out on the moth-trike across the Mirror Lake bridge.

## The world

A 4800 × 3600 valley you can cross any way you like, with ten named
landmarks: Pinewatch Town, the Windmill Terraces, Mirror Lake and its plank
bridge, Ember Meadow, the Broken Aqueduct with its waterfall, Crystal
Hollow, Sand Hollow, the Gullcry Lighthouse, Whisper Pinewood, and the
Sunspire Observatory on the snow-capped summit. Roads link them all, and
route choice is real: the bridge is the only dry lake crossing, the summit
switchbacks are short but steep (the trike crawls, the climb drains you),
and the lighthouse coast road is long, flat and fast.

- **Quest chain** — take the flame-core from the shrine, then light five
  beacons in turn (windmill, lake, crystal, sand, summit), each with a beam
  of light, a golden route dotted through the world and dashed across the
  minimap, and a distance readout. Light all five for the win screen, then
  free-roam.
- **Map & minimap** — a large minimap that matches the terrain, plus a
  full-screen parchment map (M) with every landmark labelled, beacon state,
  star-seeds, both routes and a legend. Click either map to set a waypoint.
- **Vehicle** — the moth-trike: throttle, brake, reverse, steering that
  tightens with speed, wheel dust, a dusk headlamp and a speedometer.
  Press E to mount or hop off anywhere.
- **Living vale** — villagers stroll the roads with advice, deer graze and
  bolt, birds cross the sky, butterflies work the meadow, clouds drag their
  shadows over the fields, and a long golden hour slides into dusk so the
  lit beacons take over the lighting.
- **Star-seeds** — glinting collectibles strung along the roads and
  viewpoints, so the scenic route literally pays.
- **Sound** — fully synthesized WebAudio: footsteps, seed chimes, beacon
  chords, wind and the trike's puttering engine. Mute with the ♪ button.

Everything is drawn in code on a 2D canvas — no images, no fonts, no
libraries, no network requests. It plays offline from its own files.

## Controls

| Input | Action |
| --- | --- |
| WASD / Arrow keys | Walk, or steer & throttle the trike |
| Shift | Sprint (stamina) |
| E | Ride the moth-trike / hop off |
| M or Tab | Full-screen map |
| Click minimap or map | Set a waypoint (right-click clears) |
| Hold mouse in world | Walk toward the pointer |
| H | Help |
| Esc / P | Pause |
| R | Restart the crossing |

## Run it locally

Needs Node.js 22.18 or later (only for the local server and hand-in; the
game itself is plain static files under `game/`).

```sh
node serve.ts            # serves game/ — open the printed address
node serve.ts --port 8090
```

Or serve the `game/` folder with any static HTTP server and open
`index.html`.

Hand-in (copies `game/` and `screenshots/` out and writes `dossier.json`):

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
```

Screenshots are staged from real game state via `?shot=cover|map|vehicle|summit`
(see `shots.json` and `game/src/shots.js`).

## Layout

- `game/index.html` — the page; loads `game/src/main.js`
- `game/src/world.js` — terrain, biomes, landmarks, roads, route planning
- `game/src/render.js` — oblique-projection renderer: sky, terrain, water,
  roads, buildings, beacons, labels, dusk and glows
- `game/src/player.js` — courier movement, sprint/stamina, trike physics
- `game/src/quests.js` — the beacon chain and star-seed scoring
- `game/src/hud.js` — quest panel, minimap with route, compass, screens
- `game/src/map-screen.js` — the full parchment map and legend
- `game/src/wildlife.js` — villagers, deer, birds, butterflies
- `game/src/input.js`, `game/src/audio.js`, `game/src/shots.js`
- `main.ts` — hand-in program; `serve.ts` — local static server
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

Built for the make.fun best-open-world-game bounty. Join make.fun here:
https://make.fun/r/9d3wsaqp

## License

MIT — see [LICENSE](LICENSE).
