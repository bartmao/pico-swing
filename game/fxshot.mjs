import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/Users/bytedance/Documents/Codex/2026-11-08/ssh-maochen-10-37-67-186/work/release-data/workspaces/p_Fw4qTxvHh9/.worktree/dh-pAfvV1Ohop/node_modules/playwright');
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
if (process.argv[4]) await p.addInitScript((v) => localStorage.setItem('swing_view', v), process.argv[4]);
await p.goto('file://' + process.cwd() + '/dist/game.html' + (process.argv[2] || ''));
await p.waitForFunction(() => window.__game && ['title', 'countdown', 'play'].includes(window.__game.state), null, { timeout: 30000 });
for (let i = 0; i < 4; i++) { await p.waitForTimeout(i ? 350 : 1500); await p.screenshot({ path: `shots/fx_${process.argv[3] || 't'}${i}.png` }); }
console.log(JSON.stringify(await p.evaluate(() => window.__debug())), 'errors:', errs.length, errs.slice(0, 3));
await b.close();
