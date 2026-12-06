import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/Users/bytedance/Documents/Codex/2026-11-08/ssh-maochen-10-37-67-186/work/release-data/workspaces/p_Fw4qTxvHh9/.worktree/dh-pAfvV1Ohop/node_modules/playwright');
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2 });
await p.goto('file://' + process.argv[2]);
await p.waitForFunction(() => window.__game && window.__game.state === 'title', null, { timeout: 30000 });
for (const deg of (process.argv[4] || '180,135').split(',')) {
  await p.evaluate((d) => { window.__game.state = 'paused'; window.__game.theta = d * Math.PI / 180; document.getElementById('title').classList.remove('show'); }, +deg);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${process.argv[3]}_${deg}.png` });
}
await b.close();
