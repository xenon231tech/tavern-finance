/* Tavern Finance — frontend
 * Reads chain state via the Gno RPC abci_query vm/qeval endpoint (no wallet needed).
 * Writes go through the Adena wallet extension (window.adena.DoContract).
 * TESTNET ONLY (Onyx, chain-id onyx-1). Play money: testnet GNOT + ALE.
 *
 * No yields are promised anywhere here. The vault APY is computed from swap
 * fees actually accrued on-chain; it reads 0 until fees exist.
 */

const DEPLOYER = 'g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r';
const ALE_PATH = 'gno.land/r/' + DEPLOYER + '/ale_token';
const SWAP_PATH = 'gno.land/r/' + DEPLOYER + '/tavern_swap';
const LEND_PATH = 'gno.land/r/' + DEPLOYER + '/ale_lend';
const VAULT_PATH = 'gno.land/r/' + DEPLOYER + '/mithril_vault';
// Realm bech32 addresses (path-derived; used as Approve spenders).
const SWAP_ADDR = 'g19jaldjf7h2x6m4dkkzrj3ltqeqc905wng29aw0';
const LEND_ADDR = 'g18rnt2tqzc6u0qqcsw6ms5xd8z7ewxngq4svfxm';
const VAULT_ADDR = 'g1nwg7a8qs45q2wksla9g7zf8t24hac6elwzkylf';

const CHAIN_ID = 'onyx-1';
const DEFAULT_RPC = 'https://rpc.latest.testnets.gno.land:443';
const GAS_FEE = 15000;        // ugnot (1 ugnot / 1000 gas)
const GAS_WANTED = 15000000;  // cross-realm GRC20 calls cost ~9-11.5M gas (measured locally)
const ALE_DECIMALS = 1e6;
const BLOCKS_PER_YEAR = 5256000; // ~6s blocks

const params = new URLSearchParams(location.search);
const RPC = params.get('rpc') || DEFAULT_RPC;

let account = null; // { address, coins, chainId }
let chainHeight = 0;
let poolG = 0, poolA = 0; // live swap reserves (raw ugnot / base ALE) for the ratio auto-fill

const $ = (id) => document.getElementById(id);

/* ---------- formatting ---------- */
function ugnotToGnot(u) {
  return (Number(u) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 });
}
function aleToAle(a) {
  return (Number(a) / ALE_DECIMALS).toLocaleString('en-US', { maximumFractionDigits: 6 });
}
function gnotToUgnot(g) { return Math.round(Number(g) * 1e6); }
function aleToBase(a) { return Math.round(Number(a) * ALE_DECIMALS); }
function shortAddr(a) { return a.length > 16 ? a.slice(0, 8) + '…' + a.slice(-6) : a; }
function setStatus(msg, isError) {
  const el = $('txStatus');
  el.textContent = msg;
  el.className = 'status' + (isError ? ' err' : '');
}
function numInput(id) {
  const v = Number($(id).value);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/* ---------- chain reads ---------- */
async function qeval(expr) {
  const data = encodeURIComponent(btoa(expr));
  const res = await fetch(`${RPC}/abci_query?path=vm/qeval&data=${data}`);
  if (!res.ok) throw new Error('RPC HTTP ' + res.status);
  const json = await res.json();
  const r = json.result && json.result.response;
  if (!r) throw new Error('bad RPC response');
  if (r.ResponseBase && r.ResponseBase.Error) throw new Error('qeval error: ' + (r.ResponseBase.Log || 'unknown'));
  const raw = r.ResponseBase ? r.ResponseBase.Data : r.Data;
  return atob(raw || '');
}
/* Extract integers (in printed order) from a qeval string like "(2082000 int64)". */
function intsIn(str) {
  return [...str.matchAll(/(-?\d+) int64/g)].map((m) => Number(m[1]));
}
async function fetchHeight() {
  try {
    const res = await fetch(`${RPC}/status`);
    const json = await res.json();
    chainHeight = Number(json.result.sync_info.latest_block_height) || 0;
  } catch (_) { /* height stays 0; APY shows 0 */ }
}

async function refreshSwap() {
  const [res, fees, stats] = await Promise.all([
    qeval(`${SWAP_PATH}.Reserves()`),
    qeval(`${SWAP_PATH}.Fees()`),
    qeval(`${SWAP_PATH}.SwapStats()`),
  ]);
  const [g, a] = intsIn(res);
  poolG = g; poolA = a; // live reserves for the Add-Liquidity ratio auto-fill
  $('swapResG').textContent = ugnotToGnot(g) + ' GNOT';
  $('swapResA').textContent = aleToAle(a) + ' ALE';
  $('swapPrice').textContent = g > 0
    ? '1 GNOT = ' + (a / g).toFixed(4) + ' ALE · 1 ALE = ' + (g / a).toFixed(6) + ' GNOT'
    : 'pool empty — first deposit sets the price';
  const [gf, af, vg, va] = intsIn(fees);
  $('swapFees').textContent = ugnotToGnot(gf) + ' GNOT / ' + aleToAle(af) + ' ALE';
  $('swapVaultCut').textContent = ugnotToGnot(vg) + ' GNOT / ' + aleToAle(va) + ' ALE';
  const [swaps, volG, volA] = intsIn(stats);
  $('swapVolume').textContent = swaps + ' swaps · ' + ugnotToGnot(volG) + ' GNOT / ' + aleToAle(volA) + ' ALE';
  const [ts] = intsIn(await qeval(`${SWAP_PATH}.TotalShares()`));
  $('swapShares').textContent = ts.toLocaleString('en-US');
  if (account) {
    const [mine] = intsIn(await qeval(`${SWAP_PATH}.LPShares(address("${account.address}"))`));
    $('swapMyShares').textContent = mine.toLocaleString('en-US');
  }
}

async function refreshAle() {
  const [ts] = intsIn(await qeval(`${ALE_PATH}.TotalSupply()`));
  $('aleSupply').textContent = aleToAle(ts) + ' ALE';
  if (account) {
    const [bal] = intsIn(await qeval(`${ALE_PATH}.BalanceOf(address("${account.address}"))`));
    $('aleBal').textContent = aleToAle(bal) + ' ALE';
    $('walletAle').textContent = 'ALE: ' + aleToAle(bal);
  }
}

async function refreshLend() {
  const [pool, rates, price] = await Promise.all([
    qeval(`${LEND_PATH}.PoolStats()`),
    qeval(`${LEND_PATH}.CurrentRates()`),
    qeval(`${LEND_PATH}.AlePrice()`),
  ]);
  const [sup, bor, res, csh] = intsIn(pool);
  $('lendSupplied').textContent = ugnotToGnot(sup) + ' GNOT';
  $('lendBorrowed').textContent = ugnotToGnot(bor) + ' GNOT';
  $('lendReserve').textContent = ugnotToGnot(res) + ' GNOT';
  $('lendCash').textContent = ugnotToGnot(csh) + ' GNOT';
  const [borrowRate, supplyRate, util] = intsIn(rates);
  $('lendUtil').textContent = (util / 10000).toFixed(2) + '%';
  $('lendBorrowApr').textContent = ((borrowRate / 1e9) * BLOCKS_PER_YEAR * 100).toFixed(1) + '%';
  $('lendSupplyApr').textContent = ((supplyRate / 1e9) * BLOCKS_PER_YEAR * 100).toFixed(1) + '%';
  const [p] = intsIn(price);
  $('lendAlePrice').textContent = ugnotToGnot(p) + ' GNOT / ALE (owner-set feed)';
  if (account) {
    const [mySup] = intsIn(await qeval(`${LEND_PATH}.SupplyBalance(address("${account.address}"))`));
    const [myDebt] = intsIn(await qeval(`${LEND_PATH}.BorrowBalance(address("${account.address}"))`));
    const [myColl] = intsIn(await qeval(`${LEND_PATH}.CollateralOf(address("${account.address}"))`));
    const [hf] = intsIn(await qeval(`${LEND_PATH}.HealthFactor(address("${account.address}"))`));
    $('lendMySupply').textContent = ugnotToGnot(mySup) + ' GNOT';
    $('lendMyDebt').textContent = ugnotToGnot(myDebt) + ' GNOT';
    $('lendMyColl').textContent = aleToAle(myColl) + ' ALE';
    $('lendHF').textContent = myDebt > 0 ? (hf / 100).toFixed(2) + (hf < 100 ? ' — BELOW 1.00 (at risk)' : '') : '— (no debt)';
  }
  return p; // ALE price in ugnot, reused for the vault APY
}

async function refreshVault(alePriceUgnot) {
  const st = intsIn(await qeval(`${VAULT_PATH}.VaultStats()`));
  const [staked, gFees, aFees, gClaimed, aClaimed, firstHeight] = st;
  $('vaultStaked').textContent = aleToAle(staked) + ' ALE';
  $('vaultFeesG').textContent = ugnotToGnot(gFees) + ' GNOT';
  $('vaultFeesA').textContent = aleToAle(aFees) + ' ALE';
  $('vaultClaimed').textContent = ugnotToGnot(gClaimed) + ' GNOT / ' + aleToAle(aClaimed) + ' ALE';
  $('vaultFirstFee').textContent = firstHeight > 0 ? String(firstHeight) : '— (no fees yet)';
  // APY from ACTUAL fees only: annualised fee value / staked value.
  // Annualising over a handful of blocks is meaningless noise, so the
  // figure appears only after 1000 blocks have elapsed since the first fee.
  let apy = 0, apyNote = ' — 0 until swap fees exist; past fees only, not a promise';
  if (staked > 0 && firstHeight > 0 && chainHeight > firstHeight) {
    const price = (alePriceUgnot || 100000) / 1e6; // GNOT per ALE
    const feesGnot = gFees / 1e6 + (aFees / ALE_DECIMALS) * price;
    const stakedGnot = (staked / ALE_DECIMALS) * price;
    if (stakedGnot > 0 && feesGnot > 0) {
      if (chainHeight - firstHeight >= 1000) {
        apy = (feesGnot / stakedGnot) * (BLOCKS_PER_YEAR / (chainHeight - firstHeight)) * 100;
        apyNote = ' — from actual fees accrued';
      } else {
        apyNote = ' — fees exist, but too few blocks elapsed to annualise meaningfully';
      }
    }
  }
  $('vaultApy').textContent = apy.toFixed(2) + '%' + apyNote;
  if (account) {
    const [mine] = intsIn(await qeval(`${VAULT_PATH}.StakeOf(address("${account.address}"))`));
    const [pg, pa] = intsIn(await qeval(`${VAULT_PATH}.PendingRewards(address("${account.address}"))`));
    const [cg, ca] = intsIn(await qeval(`${VAULT_PATH}.ClaimedOf(address("${account.address}"))`));
    $('vaultMyStake').textContent = aleToAle(mine) + ' ALE';
    $('vaultMyPendG').textContent = ugnotToGnot(pg) + ' GNOT';
    $('vaultMyPendA').textContent = aleToAle(pa) + ' ALE';
    $('vaultMyClaimed').textContent = ugnotToGnot(cg) + ' GNOT / ' + aleToAle(ca) + ' ALE';
  }
}

async function refreshAll() {
  try {
    await fetchHeight();
    const alePrice = await refreshLend();
    await Promise.all([refreshSwap(), refreshAle(), refreshVault(alePrice)]);
    // Recompute the swap quote too: after a swap the pool moves, and a stale
    // quote + stale minOut makes the next identical swap revert on slippage.
    await updateQuote();
  } catch (e) {
    setStatus('Read error: ' + e.message + ' — retrying.', true);
  }
}

/* ---------- swap quote ---------- */
async function updateQuote() {
  const dir = $('swapDir').value;
  const amt = numInput('swapIn');
  $('swapInUnit').textContent = dir === 'g2a' ? 'GNOT' : 'ALE';
  $('swapOutUnit').textContent = dir === 'g2a' ? 'ALE' : 'GNOT';
  $('swapApproveBtn').classList.toggle('hidden', dir === 'g2a');
  if (!amt) { $('swapQuote').textContent = '—'; $('swapMinOut').textContent = '—'; return; }
  try {
    const base = dir === 'g2a' ? gnotToUgnot(amt) : aleToBase(amt);
    const fn = dir === 'g2a' ? 'QuoteGnotToAle' : 'QuoteAleToGnot';
    const [out] = intsIn(await qeval(`${SWAP_PATH}.${fn}(${base})`));
    const fmt = dir === 'g2a' ? aleToAle : ugnotToGnot;
    $('swapQuote').textContent = fmt(out);
    $('swapMinOut').textContent = fmt(Math.floor(out * 995 / 1000));
  } catch (e) {
    $('swapQuote').textContent = 'quote failed: ' + e.message;
  }
}

/* ---------- Adena ---------- */
// NOTE: the helper must NOT be named `adena` — the Adena extension injects
// its own `window.adena` object, which overwrites a global function of the
// same name and makes `adena()` throw "adena is not a function".
function getAdena() {
  if (!window.adena || typeof window.adena.DoContract !== 'function') {
    throw new Error('Adena wallet not found. Install it from adena.app and reload.');
  }
  return window.adena;
}

async function connectWallet() {
  try {
    const a = getAdena();
    await a.AddEstablish('Tavern Finance');
    const res = await a.GetAccount();
    if (res.status !== 'success' || !res.data) throw new Error(res.message || 'Could not read Adena account.');
    account = res.data;
    $('connectBtn').textContent = 'Connected ✓';
    $('walletInfo').classList.remove('hidden');
    $('walletAddr').textContent = shortAddr(account.address);
    const coins = account.coins || '';
    const m = coins.match(/(\d+)ugnot/);
    $('walletBal').textContent = m ? 'GNOT: ' + ugnotToGnot(m[1]) : coins;
    if (account.chainId && account.chainId !== CHAIN_ID) {
      setStatus(`Adena is on ${account.chainId} — switch to ${CHAIN_ID} (Onyx testnet).`, true);
      try { await a.SwitchNetwork(CHAIN_ID); } catch (_) { /* user may switch manually */ }
    } else {
      setStatus('Wallet connected. Testnet GNOT + ALE only.');
    }
    await refreshAll();
  } catch (e) {
    setStatus('Wallet error: ' + e.message, true);
  }
}

async function doContract(pkgPath, func, args, sendUgnot) {
  const a = getAdena();
  if (!account) throw new Error('Connect Adena first.');
  // Send-field rules, learned the hard way (3 attempts):
  //   "0ugnot"  -> chain parseCoins error (non-positive coin amount)
  //   omitted   -> Adena "invalid format" (the key must be present)
  //   "1ugnot"  -> /vm.UnobservedSendError (realm never observes the coins)
  // Correct value for zero-funds calls is the EMPTY string: Adena builds a
  // valid tx, ParseCoins("") is empty coins, and nothing is unobserved.
  const value = {
    caller: account.address,
    send: sendUgnot > 0 ? sendUgnot + 'ugnot' : '',
    pkg_path: pkgPath,
    func: func,
    args: args,
  };
  const res = await a.DoContract({
    messages: [{
      type: '/vm.m_call',
      value: value,
    }],
    gasFee: GAS_FEE,
    gasWanted: GAS_WANTED,
  });
  if (res.status !== 'success') throw new Error(res.message || 'Transaction failed.');
  return res.data; // BroadcastTxCommitResult { hash, ... }
}

async function runTx(label, fn) {
  if (!account) { setStatus('Connect Adena first (top right).', true); return; }
  setStatus(label + '… confirm in Adena.');
  try {
    const tx = await doContract(...fn());
    setStatus(label + ' broadcast! Tx: ' + (tx && tx.hash ? tx.hash : 'pending'));
    await new Promise((r) => setTimeout(r, 5000));
    await refreshAll();
  } catch (e) {
    setStatus(label + ' failed: ' + e.message, true);
  }
}

async function approveAle(spenderAddr, amountBase, label) {
  if (!account) { setStatus('Connect Adena first (top right).', true); return; }
  setStatus('Approving ' + label + '… confirm in Adena.');
  try {
    const tx = await doContract(ALE_PATH, 'Approve', [spenderAddr, String(amountBase)], 0);
    setStatus('Approved ' + label + '. Tx: ' + (tx && tx.hash ? tx.hash : 'pending'));
  } catch (e) {
    setStatus('Approve failed: ' + e.message, true);
  }
}

/* ---------- actions ---------- */
function needAmount(id, what) {
  const v = numInput(id);
  if (!v) setStatus('Enter a ' + what + ' first.', true);
  return v;
}

$('connectBtn').addEventListener('click', connectWallet);

$('swapDir').addEventListener('change', updateQuote);
$('swapIn').addEventListener('input', updateQuote);
$('swapApproveBtn').addEventListener('click', () => {
  const amt = needAmount('swapIn', 'amount'); if (!amt) return;
  approveAle(SWAP_ADDR, aleToBase(amt), aleToBase(amt) + ' base ALE for the swap realm');
});
$('swapBtn').addEventListener('click', () => {
  const amt = needAmount('swapIn', 'amount'); if (!amt) return;
  if (!$('swapQuote').textContent || $('swapQuote').textContent === '—' || $('swapQuote').textContent.startsWith('quote')) {
    setStatus('Wait for the quote to load first.', true); return;
  }
  const dir = $('swapDir').value;
  const out = Number($('swapMinOut').textContent.replace(/,/g, '')) || 0;
  if (dir === 'g2a') {
    runTx('Swap GNOT → ALE', () => [SWAP_PATH, 'SwapGnotForAle', [String(gnotToUgnot(out))], gnotToUgnot(amt)]);
  } else {
    runTx('Swap ALE → GNOT', () => [SWAP_PATH, 'SwapAleForGnot', [String(aleToBase(amt)), String(gnotToUgnot(out))], 0]);
  }
});

$('liqApproveBtn').addEventListener('click', () => {
  const amt = needAmount('liqAle', 'ALE amount'); if (!amt) return;
  approveAle(SWAP_ADDR, aleToBase(amt), aleToBase(amt) + ' base ALE for the swap realm');
});
$('liqAddBtn').addEventListener('click', () => {
  const g = needAmount('liqGnot', 'GNOT amount'); if (!g) return;
  const a = needAmount('liqAle', 'ALE amount'); if (!a) return;
  runTx('Add liquidity', () => [SWAP_PATH, 'AddLiquidity', [String(aleToBase(a))], gnotToUgnot(g)]);
});
/* Auto-fill the other side of an Add Liquidity deposit at the live pool ratio.
   The realm rejects deposits whose ratio is off by more than 1%, so typing
   round numbers on both sides always failed while the pool was imbalanced.
   Programmatic .value assignment does not fire 'input', so the two listeners
   cannot loop. */
$('liqGnot').addEventListener('input', () => {
  const g = numInput('liqGnot');
  if (g > 0 && poolG > 0 && poolA > 0) $('liqAle').value = (g * poolA / poolG).toFixed(6);
});
$('liqAle').addEventListener('input', () => {
  const a = numInput('liqAle');
  if (a > 0 && poolG > 0 && poolA > 0) $('liqGnot').value = (a * poolG / poolA).toFixed(6);
});
$('liqRemoveBtn').addEventListener('click', () => {
  const s = needAmount('liqShares', 'share amount'); if (!s) return;
  runTx('Remove liquidity', () => [SWAP_PATH, 'RemoveLiquidity', [String(Math.round(s))], 0]);
});

$('faucetBtn').addEventListener('click', () => {
  runTx('Claim 100 ALE', () => [ALE_PATH, 'Faucet', [], 0]);
});

$('lendSupplyBtn').addEventListener('click', () => {
  const amt = needAmount('lendSupplyAmt', 'GNOT amount'); if (!amt) return;
  runTx('Supply GNOT', () => [LEND_PATH, 'Supply', [String(gnotToUgnot(amt))], gnotToUgnot(amt)]);
});
$('lendWithdrawBtn').addEventListener('click', () => {
  const s = needAmount('lendWithdrawAmt', 'share amount'); if (!s) return;
  runTx('Withdraw', () => [LEND_PATH, 'Withdraw', [String(Math.round(s))], 0]);
});
$('lendCollApproveBtn').addEventListener('click', () => {
  const amt = needAmount('lendCollAmt', 'ALE amount'); if (!amt) return;
  approveAle(LEND_ADDR, aleToBase(amt), aleToBase(amt) + ' base ALE for the lend realm');
});
$('lendCollBtn').addEventListener('click', () => {
  const amt = needAmount('lendCollAmt', 'ALE amount'); if (!amt) return;
  runTx('Add collateral', () => [LEND_PATH, 'AddCollateral', [String(aleToBase(amt))], 0]);
});
$('lendBorrowBtn').addEventListener('click', () => {
  const amt = needAmount('lendBorrowAmt', 'GNOT amount'); if (!amt) return;
  runTx('Borrow GNOT', () => [LEND_PATH, 'Borrow', [String(gnotToUgnot(amt))], 0]);
});
$('lendRepayBtn').addEventListener('click', () => {
  const amt = needAmount('lendRepayAmt', 'GNOT amount'); if (!amt) return;
  runTx('Repay', () => [LEND_PATH, 'Repay', [String(gnotToUgnot(amt))], gnotToUgnot(amt)]);
});
$('lendRemoveCollBtn').addEventListener('click', () => {
  const amt = needAmount('lendRemoveCollAmt', 'ALE amount'); if (!amt) return;
  runTx('Remove collateral', () => [LEND_PATH, 'RemoveCollateral', [String(aleToBase(amt))], 0]);
});

$('vaultApproveBtn').addEventListener('click', () => {
  const amt = needAmount('vaultStakeAmt', 'ALE amount'); if (!amt) return;
  approveAle(VAULT_ADDR, aleToBase(amt), aleToBase(amt) + ' base ALE for the vault');
});
$('vaultStakeBtn').addEventListener('click', () => {
  const amt = needAmount('vaultStakeAmt', 'ALE amount'); if (!amt) return;
  runTx('Stake ALE', () => [VAULT_PATH, 'Stake', [String(aleToBase(amt))], 0]);
});
$('vaultClaimBtn').addEventListener('click', () => {
  runTx('Claim rewards', () => [VAULT_PATH, 'Claim', [], 0]);
});
$('vaultUnstakeBtn').addEventListener('click', () => {
  const amt = needAmount('vaultUnstakeAmt', 'ALE amount'); if (!amt) return;
  runTx('Unstake ALE', () => [VAULT_PATH, 'Unstake', [String(aleToBase(amt))], 0]);
});

/* ---------- tabs ---------- */
document.querySelectorAll('.tab').forEach((t) => {
  t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
    document.querySelectorAll('.tabpage').forEach((x) => x.classList.add('hidden'));
    t.classList.add('active');
    $('tab-' + t.dataset.tab).classList.remove('hidden');
  });
});

/* ---------- boot ---------- */
$('rpcLabel').textContent = RPC;
refreshAll();
setInterval(refreshAll, 10000);
