// Dump world-space boxes of meshes hanging from the gondola pivot(s) at rest, to place the seat eye point.
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const pw = require('./node_modules/playwright-core');
const root = path.dirname(new URL(import.meta.url).pathname);
const browser = await pw.chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
for (const ride of [0, 1]) {
  const page = await browser.newPage();
  await page.goto('file://' + path.join(root, `dist/game.html?debug&ride=${ride}`));
  await page.waitForFunction(() => window.__debug && window.__debug().state === 'title', null, { timeout: 30000 });
  const out = await page.evaluate(() => {
    const { scene } = window.__three;
    const pivots = [];
    scene.traverse((o) => { if (['SwingPivot', 'Pivot_L'].includes(o.name) && o.parent.visible) pivots.push(o); });
    const p = pivots[0];
    p.rotation.x = 0; p.updateMatrixWorld(true);
    const B = p.parent.parent.constructor; // unused
    const res = { pivot: p.name, pos: p.getWorldPosition(new p.position.constructor()).toArray().map((v) => +v.toFixed(2)), meshes: [] };
    const box = new (window.__three.Box3 || Object)();
    p.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      const s = b.max.clone().sub(b.min);
      if (s.length() < 0.25) return;
      res.meshes.push([o.name, b.min.toArray().map((v) => +v.toFixed(2)), b.max.toArray().map((v) => +v.toFixed(2))]);
    });
    return res;
  });
  console.log(JSON.stringify(out));
  await page.close();
}
await browser.close();
