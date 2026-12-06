// Flat-screen smoke test + screenshots of the VR viewpoints via ?xrview=stand|seat (no headset needed).
// usage: node xrshot.mjs "<query>" <out.png> [waitMs] ...  (pairs repeat)
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const pw = (() => { for (const p of ['./node_modules/playwright-core', '../../node_modules/playwright-core']) { try { return require(p); } catch { /* next */ } } throw new Error('playwright-core not found'); })();

const root = path.dirname(new URL(import.meta.url).pathname);
const file = 'file://' + path.join(root, 'dist/game.html');
fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
const browser = await pw.chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 3) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(file + args[i]);
  await page.waitForFunction(() => window.__debug && window.__debug().state !== 'loading', null, { timeout: 30000 });
  await page.waitForTimeout(+(args[i + 2] || 1500));
  await page.screenshot({ path: path.join(root, 'shots', args[i + 1]) });
  console.log(args[i], JSON.stringify(await page.evaluate(() => window.__debug())), errs.length ? 'ERR ' + errs.join(' | ') : 'ok');
  await page.close();
}
await browser.close();
