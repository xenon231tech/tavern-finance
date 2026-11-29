/* Screenshot capture for the Tavern Finance GNS pair.
 * - Starts local gnodev (all 6 realm dirs + GNS stand-in), seeds BOTH pools
 *   (5 GNOT + 50 ALE, 5 GNOT + 50 GNS), does one GNOT->GNS swap.
 * - Serves the local frontend, clicks the GNS pair button, screenshots the
 *   Swap tab (docs/swap-gns.png) and the same tab with a 0.1 GNOT quote
 *   (docs/swap-gns-quote.png), 1280px wide like the other docs shots.
 * - Everything is local (gnodev + http.server + Playwright, no proxy).
 *   abci_query calls are fulfilled server-side via curl (Playwright route
 *   interception), same pattern as video/shots.mjs — the data is unaltered
 *   pass-through.
 */
import { chromium } from 'playwright';
import { execFileSync, spawn } from 'child_process';
import { createRequire } from 'module';

const WS = '/home/hatch/workspace/gnome-tavern-defi';
const OUT = WS + '/docs';
const RPC = 'http://127.0.0.1:26657';
const KEY_ADDR = 'g1n7geg7d7cy28su46e3e0hl3awea74ymhje40u7';
const KEY_PASS = 'test1234';
const DEPLOYER = 'g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r';
const GNS_POOL = `gno.land/r/${DEPLOYER}/tavern_swap_gns`;
const GNS_TOKEN = 'gno.land/r/gnoswap/gns';
const ALE_TOKEN = `gno.land/r/${DEPLOYER}/ale_token`;
const ALE_POOL = `gno.land/r/${DEPLOYER}/tavern_swap`;
const GNS_POOL_ADDR = 'g19u8arj9ymaumd47vf502krrlzdmcaa9ym2gnqw';
const ALE_POOL_ADDR = 'g19jaldjf7h2x6m4dkkzrj3ltqeqc905wng29aw0';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function call(pkgpath, func, args, send = '') {
  const cmd = [
    '/home/hatch/go/bin/gnokey', 'maketx', 'call',
    '-pkgpath', pkgpath, '-func', func,
    '-gas-fee', '15000ugnot', '-gas-wanted', '15000000',
    '-send', send, '-chainid', 'dev',
    '-remote', RPC, '-insecure-password-stdin', KEY_ADDR,
  ];
  for (const a of args) cmd.push('-args', a);
  // NOTE: spawn() has no `input` option — the password must be written
  // to the child's stdin explicitly, then stdin closed, or gnokey blocks
  // forever waiting for it.
  const p = spawn(cmd[0], cmd.slice(1));
  p.stdin.write(KEY_PASS + '\n');
  p.stdin.end();
  return new Promise((resolve) => {
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (rc) => resolve({ rc, out }));
  });
}

async function qeval(expr) {
  const data = encodeURIComponent(Buffer.from(expr).toString('base64'));
  const body = execFileSync('curl', ['-s', '--max-time', '30', `${RPC}/abci_query?path=vm/qeval&data=${data}`], { maxBuffer: 10 * 1024 * 1024 });
  const j = JSON.parse(body.toString());
  const resp = j.result.response;
  const raw = resp.ResponseBase ? resp.ResponseBase.Data : resp.Data;
  return Buffer.from(raw, 'base64').toString();
}

async function main() {
  // ---- 1. gnodev ----
  const gnodev = spawn('/home/hatch/go/bin/gnodev',
    ['./realm/ale_token', './realm/tavern_swap', './realm/ale_lend',
     './realm/mithril_vault', './realm/tavern_swap_gns', './e2e/gns_standin',
     '-add-account', `${KEY_ADDR}=1000000000000ugnot`],
    { cwd: WS, stdio: ['ignore', 'ignore', 'ignore'],
      env: { PATH: '/home/hatch/go/bin:/home/hatch/go1.25/bin:/usr/local/bin:/usr/bin:/bin', HOME: '/home/hatch' } });
  try {
    for (let i = 0; i < 30; i++) {
      try {
        const s = JSON.parse(execFileSync('curl', ['-s', '--max-time', '5', `${RPC}/status`]).toString());
        if (s.result.sync_info.latest_block_height >= '1') break;
      } catch (_) { /* not up yet */ }
      await sleep(2000);
    }
    console.log('gnodev up');

    // ---- 2. seed both pools + one GNS swap ----
    const steps = [
      ['GNS faucet', GNS_TOKEN, 'Faucet', [], ''],
      ['GNS approve', GNS_TOKEN, 'Approve', [GNS_POOL_ADDR, '50000000'], ''],
      ['GNS addliq', GNS_POOL, 'AddLiquidity', ['50000000'], '5000000ugnot'],
      ['ALE faucet', ALE_TOKEN, 'Faucet', [], ''],
      ['ALE approve', ALE_TOKEN, 'Approve', [ALE_POOL_ADDR, '50000000'], ''],
      ['ALE addliq', ALE_POOL, 'AddLiquidity', ['50000000'], '5000000ugnot'],
      ['GNS swap 0.1 GNOT', GNS_POOL, 'SwapGnotForGns', ['0'], '100000ugnot'],
    ];
    for (const [label, pkg, fn, args, send] of steps) {
      const { rc, out } = await call(pkg, fn, args, send);
      console.log(`${label}: rc=${rc} | ${out.split('\n')[0] || ''}`);
      if (rc !== 0) throw new Error(label + ' failed: ' + out.slice(0, 300));
    }
    console.log('GNS reserves:', await qeval(`${GNS_POOL}.Reserves()`));
    console.log('GNS fees:', await qeval(`${GNS_POOL}.Fees()`));
    console.log('GNS stats:', await qeval(`${GNS_POOL}.SwapStats()`));

    // ---- 3. http server for the frontend ----
    const http = spawn('python3', ['-m', 'http.server', '8000', '--bind', '127.0.0.1'],
      { cwd: WS + '/frontend', stdio: 'ignore' });
    await sleep(1500);

    // ---- 4. Playwright ----
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.route('**/abci_query?**', async (route) => {
      try {
        const body = execFileSync('curl', ['-s', '--max-time', '30', route.request().url()], { maxBuffer: 10 * 1024 * 1024 });
        await route.fulfill({ status: 200, contentType: 'application/json', body });
      } catch (e) {
        console.error('rpc route failed', String(e).slice(0, 200));
        await route.abort();
      }
    });
    await page.goto('http://127.0.0.1:8000/?rpc=http://127.0.0.1:26657', { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(5000);
    await page.click('#pairGnsBtn');
    await page.waitForTimeout(4000);
    await page.screenshot({ path: `${OUT}/swap-gns.png`, fullPage: true });
    console.log('swap-gns.png done');
    await page.fill('#swapIn', '0.1');
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/swap-gns-quote.png`, fullPage: true });
    console.log('swap-gns-quote.png done');
    await browser.close();
    http.kill();
    console.log('ALL GNS SHOTS DONE');
  } finally {
    gnodev.kill();
  }
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
