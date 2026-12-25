// BotArena adalah arena duel sealed-bid tempat bot otonom saling
// menawar secara tertutup untuk memperebutkan petak dan poin.
// Gamenya sendiri berupa app statis yang berjalan sepenuhnya
// offline dari folder game/, tanpa server dan tanpa network.
//
// File ini adalah entrypoint program/v1 untuk grader: tugasnya
// menyerahkan salinan game/ dan screenshots/ ke direktori output,
// lalu menulis dossier.json di sana sebagai ringkasan paketnya.
//
// Cara menjalankan lokal:
//   MAKEFUN_OUTPUT_DIR=/tmp/botarena-out node main.ts
// Tanpa MAKEFUN_OUTPUT_DIR, output diarahkan ke /output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const sourceDir = import.meta.dirname;
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR?.trim() || '/output');

const gameSource = join(sourceDir, 'game');
if (!existsSync(gameSource)) {
  throw new Error(`Folder game tidak ditemukan di sebelah main.ts: ${gameSource}`);
}
if (outputDir === resolve(sourceDir)) {
  throw new Error('Direktori output tidak boleh sama dengan folder sumber main.ts.');
}

mkdirSync(outputDir, { recursive: true });

cpSync(gameSource, join(outputDir, 'game'), { recursive: true });

const screenshotsSource = join(sourceDir, 'screenshots');
const screenshotsTarget = join(outputDir, 'screenshots');
if (existsSync(screenshotsSource)) {
  cpSync(screenshotsSource, screenshotsTarget, { recursive: true });
} else {
  mkdirSync(screenshotsTarget, { recursive: true });
}

const caps = {
  text_max_bytes: 1572864,
  screenshots: { max: 4, max_bytes: 262144 },
};

const dossier = buildDossier(outputDir, caps);
writeFileSync(join(outputDir, 'dossier.json'), `${JSON.stringify(dossier, null, 2)}\n`, 'utf8');

console.log(`BotArena selesai dipaketkan ke ${outputDir}: game/, screenshots/, dossier.json.`);
