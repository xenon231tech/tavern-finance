# Tavern Finance — Submission Notes (Gnome Tavern Hackathon)

**Status: DEPLOYED LIVE on Onyx testnet 30 Nov 2026 (~04:10–04:23 WIB). All 9 txs
succeeded, live state verified via qeval + gnoweb (see "Live deployment" below).
Nothing here has been submitted to DoraHacks yet.**

## What it is

Tavern Finance is one static frontend over four Gno realms on the Onyx testnet:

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
| **Works on testnet** | Full e2e on local gnodev with exact arithmetic (below); deploy plan ready, same procedure as the already-live Tavern Dice |
| **Real DeFi mechanics** | Constant-product pricing + 0.3% fee + LP shares; per-block interest with utilisation-based rate; fee-sharing vault fed by real swap fees — all verified numerically |
| **Honesty / no fake yield** | Vault APY from actual accrued fees only (0 until fees exist); no "guaranteed APY" / "provably fair" claims anywhere; limits stated in UI, README, and here |
| **Code quality** | 21 unit tests, all passing; `gno fmt` clean; `gno lint` clean; overflow guards on swap math; `IsUserCall` + `OriginSend` + `GetCoin` security patterns from the Gno security guide |
| **UX** | One static frontend, 3 tabs, dark trading-terminal UI, live qeval reads, Adena writes, per-action ALE approvals, 0.5% slippage guard on swaps |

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

## Local verification (30 Nov 2026)

- `gno fmt -diff` clean, `gno lint` exit 0, `gno test` **21/21 pass**
  (ale_token 6, tavern_swap 5, ale_lend 6, mithril_vault 4).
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
realm/ale_lend/{ale_lend.gno, ale_lend_test.gno, gnomod.toml}
realm/mithril_vault/{mithril_vault.gno, mithril_vault_test.gno, gnomod.toml}
frontend/{index.html, style.css, app.js}
docs/{swap.png, swap-quote.png, lend.png, vault.png}
README.md  SUBMISSION.md  gnowork.toml
```
