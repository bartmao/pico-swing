// Smoke test: load dist/game.html in Chrome, screenshot title/gameplay, run one autoplay round.
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('/Users/bytedance/Documents/Codex/2026-11-08/ssh-maochen-10-37-67-186/work/release-data/workspaces/p_Fw4qTxvHh9/.worktree/dh-pAfvV1Ohop/node_modules/playwright');

const root = path.dirname(new URL(import.meta.url).pathname);
const url = 'file://' + path.join(root, 'dist/game.html');
const shots = path.join(root, 'shots');
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2, hasTouch: true });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);

await page.goto(url);
await page.waitForFunction(() => window.__game && window.__game.state === 'title', null, { timeout: 30000 });
await wait(1200);
await page.screenshot({ path: shots + '/01_title.png' });

await page.click('#diff button:nth-child(3)');
console.log('title diff click', await page.evaluate(() => [window.__debug().diff, localStorage.getItem('swing_diff')]));
await page.screenshot({ path: shots + '/06_title_hard.png' });
await page.evaluate(() => localStorage.clear());

for (const d of [0, 1, 2]) {
  await page.goto(url + '?autoplay=1&diff=' + d);
  await page.waitForFunction(() => window.__game && window.__game.state === 'play', null, { timeout: 30000 });
  const lives = await page.evaluate(() => document.querySelectorAll('#lives i').length);
  if (d === 1) {
    await wait(3000);
    await page.click('#btnPause');
    const paused = await page.evaluate(() => [window.__game.state, window.__game.time.toFixed(2)]);
    await wait(1000);
    const still = await page.evaluate(() => window.__game.time.toFixed(2));
    await page.screenshot({ path: shots + '/05_pause.png' });
    await page.click('#btnResume');
    console.log('pause', paused, 'time frozen', paused[1] === still, 'after resume', await page.evaluate(() => window.__game.state));
  }
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    if (await page.evaluate(() => window.__game.state) === 'end') break;
    await wait(250);
  }
  await wait(800);
  await page.screenshot({ path: `${shots}/04_result_${d}.png` });
  console.log('diff', d, 'lives', lives, ((Date.now() - t0) / 1000).toFixed(0) + 's', JSON.stringify(await page.evaluate(() => window.__debug())), await page.evaluate(() => document.getElementById('endStats').textContent));
}
console.log('errors:', errs.length ? errs.slice(0, 15).join('\n') : 'none');
await browser.close();
