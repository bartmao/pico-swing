// Ride switch test: title on both rides, switching persists, 动感秋千 autoplay + forced loop with the canopy lifted.
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('/Users/bytedance/Documents/Codex/2026-11-08/ssh-maochen-10-37-67-186/work/release-data/workspaces/p_Fw4qTxvHh9/.worktree/dh-pAfvV1Ohop/node_modules/playwright');
const root = path.dirname(new URL(import.meta.url).pathname);
const url = 'file://' + path.join(root, 'dist/game.html');
const shots = path.join(root, 'shots');
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
const wait = (ms) => page.waitForTimeout(ms);
const dbg = () => page.evaluate(() => window.__debug());
const t0 = Date.now();
await page.goto(url);
await page.evaluate(() => localStorage.clear());
await page.goto(url);
await page.waitForFunction(() => window.__game && window.__game.state === 'title', null, { timeout: 60000 });
console.log('load ms', Date.now() - t0);
await wait(800);
await page.screenshot({ path: `${shots}/09_title_diesel.png` });
await page.click('#ride button:nth-child(2)');
await wait(1200);
console.log('after switch', JSON.stringify(await dbg()));
await page.screenshot({ path: `${shots}/09_title_dj.png` });
await page.reload();
await page.waitForFunction(() => window.__game && window.__game.state === 'title', null, { timeout: 60000 });
console.log('persisted ride', (await dbg()).ride, await page.evaluate(() => document.querySelector('#ride button.on').textContent));
await page.click('#btnStart');
await page.waitForFunction(() => window.__game.state === 'play', null, { timeout: 10000 });
await wait(1500);
await page.screenshot({ path: `${shots}/09_dj_play.png` });
// pose shots: freeze the swing at chosen energies by overriding state each frame
const pose = async (ampDeg, theta, name) => {
  await page.evaluate(([a, th]) => {
    const g = window.__game; g.lockout = 99; g.time = 60;
    const G = 9.8 / 2.6, e = a >= 180 ? 2.05 : 1 - Math.cos(a * Math.PI / 180);
    const th2 = th * Math.PI / 180;
    g.theta = th2; g.omega = Math.sqrt(Math.max(0, 2 * G * (e - (1 - Math.cos(th2)))));
  }, [ampDeg, theta]);
  await wait(60);
  await page.evaluate(() => { window.__freeze = { th: window.__game.theta, om: window.__game.omega }; });
  for (let i = 0; i < 40; i++) { await page.evaluate(() => { Object.assign(window.__game, { theta: window.__freeze.th, omega: window.__freeze.om }); }); await wait(25); }
  console.log(name, JSON.stringify(await dbg()));
  await page.screenshot({ path: `${shots}/09_dj_${name}.png` });
};
await pose(50, 45, 'a50');
await pose(120, 110, 'a120');
await pose(180, 175, 'loop_top');
await pose(180, 90, 'loop_side');
console.log('errors:', errs.length ? errs.join('\n') : 'none');
await browser.close();
