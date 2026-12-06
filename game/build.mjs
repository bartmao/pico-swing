// Bundles src/main.js and inlines both ride GLBs into a single dist/game.html.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(root, 'dist');
fs.mkdirSync(out, { recursive: true });
const res = await build({
  entryPoints: [path.join(root, 'src/main.js')], bundle: true, minify: true, format: 'iife',
  target: ['chrome80'], write: false, legalComments: 'none',
});
const js = res.outputFiles[0].text;
const b64 = (f) => fs.readFileSync(path.join(root, '..', 'assets', f)).toString('base64');
const glbs = JSON.stringify({ diesel: b64('swing.glb'), dj: b64('swing_dj.glb') });
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8')
  .replace('<!--DATA-->', () => `<script>window.GLB_B64=${glbs};</script>`)
  .replace('/*GAME*/', () => js.replace(/<\/script/g, '<\\/script'));
fs.writeFileSync(path.join(out, 'game.html'), html);
console.log('game.html', (html.length / 1e6).toFixed(2), 'MB; js', (js.length / 1e3).toFixed(0), 'KB');
