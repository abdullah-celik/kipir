// Copies the MediaPipe Tasks Vision WASM runtime into public/ so the game
// can be self-hosted (e.g. on GitHub Pages) without depending on a CDN.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const dest = join(root, 'public/mediapipe/wasm');

// Only the classic (non-ES-module) loader is used by FilesetResolver.
const files = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];

mkdirSync(dest, { recursive: true });
for (const file of files) {
  const from = join(src, file);
  if (!existsSync(from)) {
    console.error(`[copy-wasm] missing ${from}; run npm install first`);
    process.exit(1);
  }
  cpSync(from, join(dest, file));
}
console.log(`[copy-wasm] copied ${files.length} files to public/mediapipe/wasm`);
