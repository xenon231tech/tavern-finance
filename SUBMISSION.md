# Tavern Finance — Submission Notes (Gnome Tavern Hackathon)

**Status: DEPLOYED LIVE on Onyx testnet 30 Nov 2026 (~04:10–04:23 WIB). All 9 txs
succeeded, live state verified via qeval + gnoweb (see "Live deployment" below).
Nothing here has been submitted to DoraHacks yet. A second swap pair (GNOT/GNS) was
built + verified locally afterwards and DEPLOYED LIVE 30 Nov 2026 (~05:14–05:22 WIB)
— see "GNOT/GNS pair — DEPLOYED LIVE" below.

## What it is

Tavern Finance is one static frontend over five Gno realms on the Onyx testnet:

1. **TavernSwap** — constant-product AMM, GNOT ↔ ALE. 0.3% fee per swap: 5/6 stays
   with LPs, 1/6 is sent to the Mithril Vault. LP shares, live price from the pool ratio.
2. **AleLend** — supply GNOT to earn per-block interest; borrow GNOT against ALE
   collateral (50% collateral factor, health factor shown). Interest accrues per block;
   10% to reserve, 90% to suppliers.
3. **Mithril Vault** — stake ALE, earn a pro-rata share of the **real** swap fees
   TavernSwap sends it. No yield is minted, no return is promised; the displayed APY is
   computed from fees actually accrued (0 until fees exist).
4. **ALE token** — GRC20-style token (Ale, 6 decimals, 1,000,000 max supply,
   500,000 minted to the deployer at init, rate-limited faucet: 100 ALE / 100 blocks / address).
5. **TavernSwap GNS** (DEPLOYED LIVE 30 Nov 2026, ~05:14–05:22 WIB) — second AMM
   instance, GNOT ↔ GNS, same 0.3% fee and LP math, frontend pair selector.
   See "GNOT/GNS pair — DEPLOYED LIVE" below.

Design (researched first, from `gnolang/gno` examples + docs.gno.land): the canonical
`gno.land/p/nt/grc20/v0` pattern — a `PrivateLedger` backs user transfers, a realm
`RealmTeller` lets each realm move its own balance and pull approved funds via
`TransferFrom`; realms resolve ALE through the `grc20reg` registry by key, so **no realm
imports a sibling realm**. Vault fee sync is by balance-diff (no cross-realm calls).
The lend ALE price is an owner-set feed (documented placeholder) instead of a
swap-price oracle, avoiding a cross-realm import and an oracle-manipulation surface.

## Judging-rubric mapping

| Criterion | Evidence |
|---|---|
| **Works on testnet** | Full e2e on local gnodev with exact arithmetic (below); deploy plan ready, same procedure as the already-live Tavern Dice; GNS pair built + e2e-verified and DEPLOYED LIVE 30 Nov 2026 (tx table below) |
| **Real DeFi mechanics** | Constant-product pricing + 0.3% fee + LP shares; per-block interest with utilisation-based rate; fee-sharing vault fed by real swap fees — all verified numerically |
| **Honesty / no fake yield** | Vault APY from actual accrued fees only (0 until fees exist); no "guaranteed APY" / "provably fair" claims anywhere; limits stated in UI, README, and here; GNS is GnoSwap's real token, not ours — stated in UI, README, and here |
| **Code quality** | 26 unit tests, all passing; `gno fmt` clean; `gno lint` clean; overflow guards on swap math; `IsUserCall` + `OriginSend` + `GetCoin` security patterns from the Gno security guide |
| **UX** | One static frontend, 3 tabs, dark trading-terminal UI, live qeval reads, Adena writes, per-action ALE/GNS approvals, 0.5% slippage guard on swaps, pair selector (GNOT/ALE + GNOT/GNS) |

## Honesty notes / known limits

- **Liquidation deferred to v2.** No liquidation function exists. Under-collateralised
  positions cannot be liquidated by the protocol. Stated in the UI, README, and here.
- **ALE price feed is manual** (owner-set, default 0.1 GNOT/ALE). Not a real oracle.
- **Vault APY is backward-looking only**, and is not shown until 1,000 blocks have
  elapsed since the first fee (annualising a few blocks of fees would print a nonsense number).
- **Fees arriving while nobody is staked wait** and go to the first stakers afterwards.
- Lend rates are a demo curve (~50–250% APR). ALE sent to the vault outside staking
  counts as fee revenue. Pool caps (1,000 GNOT supplied/borrowed) keep share math in int64.
- No randomness is used anywhere, so "provably fair" does not apply.
- **GNS pair (LIVE since 30 Nov ~05:22 WIB):** GNS is GnoSwap's real governance token, not ours, and it
  has no faucet — the only testnet source is buying it on GnoSwap (wrap GNOT → wGNOT,
  swap wGNOT → GNS). GNS-side swap fees stay in the pool for LPs: the deployed vault
  only ever distributes GNOT + ALE, so a GNS cut sent there would sit unaccounted
  forever.

## Local verification (30 Nov 2026)

- `gno fmt -diff` clean, `gno lint` exit 0, `gno test` **26/26 pass**
  (ale_token 6, tavern_swap 5, tavern_swap_gns 5, ale_lend 6, mithril_vault 4).
- Local gnodev e2e: **ALL E2E CHECKS PASSED**, end height 243. Exact numbers:
  - ALE: Faucet → 100,000,000 base; TotalSupply 500,100,000,000 base.
  - Lend: Supply 5,000,000 → Collateral 30,000,000 → Borrow 1,450,000 (HF 103) →
    202 blocks @ rate 216/1e9 → interest **63** (debt 1,450,063) → full repay →
    SupplyBalance 5,000,056, reserve 6; Withdraw 5,000,056; collateral removed, ALE restored.
  - Vault: Stake 10,000,000 → Pending (0,0) with zero fees → Claim (0,0).
  - Swap: AddLiquidity 5,000,000 + 50,000,000 → 5,000,000 shares;
    GNOT→ALE 100,000 → **977,508** (fee 300, vault cut 50);
    ALE→GNOT 1,000,000 → **101,653** (fee 3,000, vault cut 500);
    Vault claims (50,0) and (0,500); RemoveLiquidity 2,500,000 shares → **(2,499,148, 25,010,996)**.
  - GNS pair (e2e/run-e2e.py, **24/24 checks passed**, local stand-in GNS token
    registered under the real grc20reg key): Faucet → 100,000,000 GNS base;
    AddLiquidity 5,000,000 ugnot + 50,000,000 GNS → **5,000,000 shares**;
    GNOT→GNS 100,000 → **977,508**; GNS→GNOT 1,000,000 → **101,653**
    (GNS reserve grew by the full 1,000,000 — no vault cut, by design);
    vault bank balance **50 ugnot**, vault GNS balance **0**;
    RemoveLiquidity 2,500,000 shares → **(2,499,148, 25,011,246)**.
    Gas 5.4M–10.5M per call; gas-wanted 15,000,000 is safe.
  - Gas used per call (local): Faucet 5.87M, Supply 5.19M, Approve 5.61M,
    AddCollateral 8.99M, Borrow 5.49M, Repay 5.47M, Withdraw 4.82M,
    RemoveCollateral 9.06M, Stake 10.09M, Claim 7.52–10.75M,
    AddLiquidity 9.96M, SwapGnotForAle 10.34M, SwapAleForGnot 11.42M,
    RemoveLiquidity 9.06M, SyncFees 6.02M. **8,000,000 gas-wanted is NOT enough.**
- Frontend screenshots vs live local chain state: `docs/swap.png`,
  `docs/swap-quote.png` (0.1 GNOT → 0.9595 ALE, min-out 0.954702), `docs/lend.png`
  (supplied 5, borrowed 1, utilisation 20%, borrow APR 94.6%, supply APR 16.8%),
  `docs/vault.png` (staked 10 ALE, fees 0.00005 GNOT / 0.0005 ALE, APY 0.00% with the
  too-few-blocks note). All on-screen numbers were checked against the chain state above.
  GNS pair screenshots: `docs/swap-gns.png` (GNS pair selected, pool 5.09995 GNOT /
  49.022492 GNS, 1 swap, fees 0.0003 GNOT / 0 GNS, vault cut 0.00005 GNOT / 0 GNS) and
  `docs/swap-gns-quote.png` (0.1 GNOT → 0.939975 GNS, min-out 0.935275) — both read
  directly off the screen and matched against the seeded local chain state.

## Live deployment (Onyx testnet — EXECUTED 30 Nov 2026, user-approved)

Chain: Onyx, chain-id `onyx-1`, RPC `https://rpc.latest.testnets.gno.land:443`,
gnoweb `https://latest.testnets.gno.land`. Min fee 1 ugnot / 1,000 gas.

Deployer/keeper: gnokey key **`tavern`**, address
`g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r` — balance **95.5184 GNOT** before,
**73.9807 GNOT** after (sequence 14). Funding sources: the tavern key (deploy + seed)
and the user's own Adena **Account 1 (299.395171 GNOT)** as seed/player funds once live;
the user interacts from his own Adena address after deploy.

Method (same as Tavern Dice, already proven live): `gnokey` cannot reach the public RPC
from this VM, so each tx was built offline (`gnokey maketx`), signed offline
(`gnokey sign`, account 3536), amino-binary encoded, and broadcast with `curl` POST
JSON-RPC `broadcast_tx_commit` — GET broadcast fails with an empty reply for txs over
~16KB. Realm addresses verified against the chain derivation
(sha256("pkgPath:"+path)[:20], bech32 hrp "g").

| # | Tx | Hash | Height | Gas used / wanted |
|---|---|---|---|---|
| 1 | `addpkg` ale_token | `d464fc4a8eac7c1a504a8c19d6de04e0df52c47c13aeebe84b59f86e12c6f062` | 1508711 | 16,413,989 / 25,000,000 |
| 2 | `addpkg` tavern_swap (retry; first attempt OutOfGas at 25M, fee 25,000 charged) | `5f632b55e6cb62e67e4196be7461831637badee925717cf1d82b571900686331` | 1508795 | 27,587,985 / 30,000,000 |
| 3 | `addpkg` ale_lend | `e41cb70fc5bd1f114f45913d10e9c2e34b018729d3fc55c606944a57b1c1f3f5` | 1508838 | 32,364,918 / 35,000,000 |
| 4 | `addpkg` mithril_vault | `1f0583f82264501c85c555d8296d25a15bdf07b8d4df59030dd46feb3d55f247` | 1508840 | 23,817,220 / 30,000,000 |
| 5 | `call` ale_token.`Approve` (swap, 50 ALE) | `21b543b7f0e0d31b78b6b88c4c0b33030c1883d39ae2942ba56b34cf1707300c` | 1508859 | 5,612,993 / 15,000,000 |
| 6 | `call` tavern_swap.`AddLiquidity` (50 ALE + 5 GNOT) | `64b0be4259eedfc7aa02f8f942cc355a3d0262be79d2b9fce32061536996c6df` | 1508861 | 10,291,439 / 15,000,000 |
| 7 | `call` ale_lend.`Supply` (5 GNOT) | `c0671d9ca0dfdd4005ed7e39e0b4c0e5425417e22899a6802e96f2af3a925a37` | 1508862 | 5,186,026 / 15,000,000 |
| 8 | `call` ale_token.`Approve` (vault, 10 ALE) | `89ee2ef7828c21e19904fa5cfe14d6eb70a21391f0599f314b57a248fd664a7a` | 1508864 | 5,613,293 / 15,000,000 |
| 9 | `call` mithril_vault.`Stake` (10 ALE) | `d4d77c24c50f7a7f71049bd197cc6246751292fa52e8172d4c4bfe1ef6d23722` | 1508866 | 10,975,183 / 15,000,000 |

**Actual cost: 21.5377 GNOT total** (95.5184 → 73.9807) vs the 14.6 estimate. The
overrun is entirely storage deposits: **11.3177 GNOT actual vs 4.41 estimated** —
the deposit lands tens of blocks after the deploy block, at ~160 ugnot/byte on average,
not the 100/byte the estimate assumed. Fees only 0.22 GNOT. The 10 GNOT seed is NOT
spent: 5 GNOT sits in the swap pool (deployer holds 5,000,000 LP shares) and 5 GNOT in
the lend pool (deployer supply balance 5,000,000), both recoverable via RemoveLiquidity /
Withdraw. Sunk cost (fees + deposits) ≈ 11.54 GNOT.

Live state verified via qeval on Onyx at deploy (30 Nov ~04:23 WIB): Swap Reserves (5,000,000 GNOT, 50,000,000 ALE),
TotalShares 5,000,000, Fees (0,0,0,0); Lend PoolStats supplied 5,000,000 / borrowed 0 /
cash 5,000,000; Vault VaultStats staked 10,000,000; ALE TotalSupply 500,000,000,000 base;
deployer ALE balance 499,940,000,000 (500,000 − 50 swap − 10 vault). All 4 realms render
HTTP 200 on gnoweb.

Live state after user testing (qeval, 30 Nov ~04:47 WIB): Swap Reserves (55,816,085 ugnot
GNOT, 4,493,480 base ALE), TotalShares 5,000,000; SwapStats 4 swaps, volume 52 GNOT /
10 ALE; Fees 0.156 GNOT / 0.03 ALE, vault cut 0.026 GNOT / 0.005 ALE; Lend PoolStats
supplied 16,000,000 / borrowed 0 / cash 16,000,000; Vault VaultStats staked 110,000,000
base (110 ALE), fees accrued 0.0255 GNOT / 0.005 ALE; ALE TotalSupply 500,100,000,000
base (500,000 + 100 faucet claim). The user confirmed the full write path himself on
Onyx: faucet claim (100 ALE), swaps GNOT→ALE and ALE→GNOT, Lend supply, Vault stake —
all from his own Adena Account 1. (Note: the pool is heavily imbalanced after his
50 GNOT swap — 55.8 GNOT vs 4.49 ALE — so swap rates are currently poor; rebalancing
is a deployer/owner action, not yet done.)

**Pool rebalance — DONE 30 Nov ~05:05 WIB (user-approved).** The pool had drifted to
57.604536 GNOT / 4.845795 ALE (1 GNOT = 0.084 ALE). Rebalanced by a deployer-key
arbitrage swap, not by removing liquidity (AddLiquidity enforces within-1% of the
current ratio, and the user's 274,702 LP shares would have stayed behind at the old
ratio). Exact math from the realm formula (997/1000, vault cut x/2000): swap
48.07205 ALE → 52.315156 GNOT (minOut 52,053,580). Tx1 `ale_token.Approve` (swap
realm, 48,072,050 base): hash
`73581b75757c3198e34cb808609756a99fe4c77dec96a84bdbdda2eb36ac3709`, height 1509576,
gas 5,855,603/15,000,000. Tx2 `tavern_swap.SwapAleForGnot(48072050, 52053580)`:
hash `3b0505a5fc9c486a85e98537b65df177eacc5dca374f1797a4366deee0a3a082`, height
1509583, gas 12,360,016/15,000,000. Verified via qeval: pool now 5.28938 GNOT /
52.893809 ALE = **1 GNOT = 10.0000 ALE exactly** (original seed price restored);
6 swaps, volume 52 GNOT / 58.17205 ALE, fees 0.156 GNOT / 0.174516 ALE, vault cut
0.026 / 0.029086. Tavern key balance 126.265156 GNOT. User LP shares untouched.

## GNOT/GNS pair — DEPLOYED LIVE (30 Nov 2026, ~05:14–05:22 WIB, user-approved)

**GNS source (verified on-chain 30 Nov 2026, ~04:50–04:55 WIB).** GNS is GnoSwap's real
governance token: realm `gno.land/r/gnoswap/gns` (gnoweb HTTP 200), Symbol `"GNS"`,
Name `"Gnoswap"`, Decimals 6, TotalSupply 150,000,000 GNS (100M initial mint + 50M
emission minted so far). Standard GRC20 interface (Transfer / Approve / TransferFrom /
BalanceOf / TotalSupply / Name / Symbol / Decimals) via the grc20reg registry key
`gno.land/r/gnoswap/gns.GNS`. **No faucet/mint function** — the only callable mint is
`MintGns`, restricted to the emission contract. 14 addresses hold GNS on Onyx.
The live GnoSwap wGNOT/GNS pool exists at fee tier 3000 only
(`pool.ExistsPoolPath` true at 3000, false at 100/500/10000): ~1,166.96 wGNOT /
~5,483.64 GNS liquidity. Dry quotes via `router.DrySwapRoute` (router
`g1vc883gshu5z7ytk5cdynhc8c2dh67pdp4cszkp`, fee 15 bps, not halted): 10 wGNOT →
**42.930293 GNS**; 5 wGNOT → 21.477060 GNS; 20 wGNOT → 85.765443 GNS.

**Acquisition path (testnet only):** `wugnot.Deposit` with `-send <N>ugnot` → N wGNOT 1:1,
then `wugnot.Approve(router, amount)`, then `router.ExactInSingleSwapRoute` (router does
NOT accept native ugnot — must wrap first). GnoSwap docs publish no GNS faucet; the
GnoSwap app (beta.gnoswap.io) is the UI route for the same swap.

**What was built.** `realm/tavern_swap_gns/` — a second TavernSwap instance (same 0.3%
fee, same LP-share math, same honest-limits notes), own gnomod.toml, 5 unit tests.
Frontend: pair selector (GNOT/ALE + GNOT/GNS) sharing the Swap/Liquidity cards, plus a
GNS token card (balance, total supply, "Get GNS on GnoSwap" link). Design constraint
documented in the realm header, UI and README: **GNS-side swap fees stay in the pool**
(the deployed Mithril Vault only distributes GNOT + ALE and is immutable, so a GNS cut
would strand); GNOT-side swaps forward the 1/6 vault cut in GNOT like the ALE pool.

**Deploy — EXECUTED 30 Nov 2026, ~05:14–05:22 WIB (user-approved, seed at market rate).**
Same offline method as the main deploy (maketx + sign, account 3536, amino-encode,
POST `broadcast_tx_commit`). From the `tavern` key, all testnet:

| # | Tx | Hash | Height | Gas used / wanted |
|---|---|---|---|---|
| 1 | `call` wugnot.`Deposit` `-send 12000000ugnot` → 12 wGNOT | `822636cc08737e8f6e391b841be6b552221f2204a1bed59f7e70a98246b11796` | 1509761 | 9,648,623 / 15,000,000 |
| 2 | `call` wugnot.`Approve` (router, 12,000,000) — retry; first attempt reverted: `gnokey -args "addr amount"` passes ONE arg, the realm wants 2 (spender, amount); repeated `-args` flags fixed it | `e89c156ffae119e3d1e97c76c663d0078630930c07fa4e40ae7948c9ec30897b` | 1509779 | 7,156,721 / 15,000,000 |
| 3 | `call` router.`ExactInSingleSwapRoute` wGNOT → GNS, amountIn `"12000000"`, route `gno.land/r/gnoland/wugnot.wugnot:gno.land/r/gnoswap/gns.GNS:3000`, minOut `51000000`, sqrtPriceLimitX96 `"0"` (0 = disabled, per router docs), deadline +3600s, referrer `""` → **51,504,925 GNS** (exactly the live DrySwapRoute quote) | `ccbb5c02f0f01bd4c3fa9b3a00241209e1ab36bdbc6a86c6e30cdea4876925c9` | 1509823 | **128,361,888 / 200,000,000** |
| 4 | `addpkg` tavern_swap_gns | `d0ef7b8f1a69bb9daf6694a76de9a469c78e144303b15b220b7a7fe3b9cad97a` | 1509830 | 28,931,719 / 35,000,000 |
| 5 | `call` gns.`Approve` (pool `g19u8arj9ymaumd47vf502krrlzdmcaa9ym2gnqw`, 21,460,385) | `ca59a28db1bd331bf6b6323608e85497cef61c31a7821655e827a6e50b33c9b0` | 1509834 | 6,426,875 / 15,000,000 |
| 6 | `call` tavern_swap_gns.`AddLiquidity(21460385)` `-send 5000000ugnot` → seed 5 GNOT + 21,460,385 GNS, 5,000,000 LP shares (retry; first attempt OutOfGas at 15M, used 15,205,473) | `44540ac438e6d8d73e607696b2865042d88a6def6e812548c81c45449d4d107f` | 1509847 | 15,540,978 / 25,000,000 |

**Seed-price math (market rate, user-chosen).** Live DrySwapRoute quote at deploy time:
12 wGNOT → **51,504,925 GNS** = 4.292077 GNS per wGNOT. Seed = 5 GNOT +
5 × 4.292077 = **21,460,385 GNS base**, so the pool opened at exactly the GnoSwap
market rate (1 GNOT = 4.292077 GNS) instead of the 1 GNOT = 10 GNS mirror of the ALE
pool (~2.3× above market — would have invited arbitrage). Deployer keeps a spare
**30,044,540 GNS base** (51,504,925 − 21,460,385) for future top-ups.

**Live state verified via qeval on Onyx at deploy (30 Nov ~05:22 WIB):** GNS pool
Reserves (5,000,000 GNOT, 21,460,385 GNS), TotalShares 5,000,000, deployer LP shares
5,000,000, Fees (0,0,0,0); `QuoteGnotToGns(100000)` = **419,554** (0.1 GNOT →
0.419554 GNS, consistent with the 4.292077 rate after the 0.3% fee). Realm renders
HTTP 200 on gnoweb:
`https://latest.testnets.gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/tavern_swap_gns`.

**Gas lesson — GnoSwap swaps are ~128M gas.** The router swap (tx 3) ran OutOfGas three
times at 15M, 30M and 60M gas-wanted before succeeding at 200M with **128,361,888 gas
used** — the swap crosses concentrated-liquidity ticks and the cost is dominated by
storage reads/writes, not the transfer itself. Arg format was NOT the problem: the
signature was verified against the router's own source (`ExactInSingleSwapRoute(cur
realm, inputToken, outputToken, amountIn, routeArr, amountOutMin, sqrtPriceLimitX96,
deadline, referrer)`, all amounts as decimal strings) and the dry quote reproduced the
exact on-chain output. Any future GnoSwap interaction from this key should budget
**200M gas-wanted** for a router swap. (Onyx block MaxGas is 3,000,000,000, so a 200M
tx fits easily.) Also note: `gnokey maketx -args` does NOT split on spaces — pass each
argument as its own repeated `-args` flag (tx 2's first attempt failed on this).

**Cost accounting.** Tavern key balance 126.265156 → **105.784356 GNOT** (sequence 27).
Total outlay **20.4808 GNOT** = 12 GNOT wrapped → GNS (now held as 51.504925 GNS, of
which 21.460385 GNS is in the pool and 30.04454 GNS spare in the deployer wallet) +
5 GNOT pool seed (deployer holds 5,000,000 LP shares, recoverable) + **0.44 GNOT fees**
(all 11 tx attempts, incl. the 3 OOG router attempts and the OOG AddLiquidity attempt;
sum verified from the `gas_fee` fields in `/tmp/rebalance/gns-tx*.json`) + **~3.0408
GNOT storage deposits**. Sunk cost (fees + deposits) ≈ 3.48 GNOT.

## Demo video

`docs/demo-video.mp4` — 1:28, 1920×1080, 25 fps, H.264 + AAC, 8.9 MB (recorded
30 Nov 2026, ~04:40 WIB). English narration (Piper `en_US-lessac-medium`). Ken-Burns
zoompan over real captures only: live Vercel frontend (Swap / Lend / Vault tabs, live
Onyx numbers as captured: pool 5.9995 GNOT / 41.687511 ALE, 5,000,000 LP shares,
1 swap / 1 GNOT volume / 0.003 GNOT fees / 0.0005 vault cut; Lend supplied 6 GNOT /
borrowed 0; Vault staked 10 ALE, APY 0.00%), a 2×2 grid of the four live gnoweb realm
pages, and a real swap executed on a local gnodev with the same 5 GNOT + 50 ALE seed
(0.1 GNOT → 0.977508 ALE, height 9, gas 10,337,992). No live-chain transaction was
made for the video; the live pool was left untouched. Public link (hosted on the
Vercel site, verified 200, video/mp4, 9,329,623 bytes):
https://tavern-finance-xenon231techs-projects.vercel.app/demo-video.mp4

## Files

```
realm/ale_token/{ale_token.gno, ale_token_test.gno, gnomod.toml}
realm/tavern_swap/{tavern_swap.gno, tavern_swap_test.gno, gnomod.toml}
realm/tavern_swap_gns/{tavern_swap_gns.gno, tavern_swap_gns_test.gno, gnomod.toml}  (DEPLOYED LIVE 30 Nov 2026, ~05:14–05:22 WIB)
realm/ale_lend/{ale_lend.gno, ale_lend_test.gno, gnomod.toml}
realm/mithril_vault/{mithril_vault.gno, mithril_vault_test.gno, gnomod.toml}
e2e/{run-e2e.py, gns_standin/gns.gno}  (local e2e only; stand-in NEVER deployed)
frontend/{index.html, style.css, app.js}
docs/{swap.png, swap-quote.png, lend.png, vault.png, swap-gns.png, swap-gns-quote.png}
README.md  SUBMISSION.md  gnowork.toml
```
