// Vale of Nine Lanterns — hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/ (index.html plus its ES
// modules; no build step, no library, no network request). This program
// copies game/ and screenshots/ beside it into /output — or into
// MAKEFUN_OUTPUT_DIR when run locally — and writes /output/dossier.json
// with buildDossier from the vendored make.fun library, which is the
// summary the judge reads.
//
// Play locally:   node serve.ts          (then open the printed address)
// Hand in locally: MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's own caps, so a local run refuses exactly what the scorer
// would refuse: at most 4 screenshots of 256 KiB, a game/ tree of at
// most 993 entries and 48 MiB, paths up to 1000 bytes, and a 160 KiB
// dossier text budget.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`dossier.json written (${dossier.length} bytes) to ${outputDir}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: buildDossier refuses this entry: ${err.message}`);
    console.error('Check screenshots/ (3-4 images, each at most 256 KiB) and game/ size, then run again.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
