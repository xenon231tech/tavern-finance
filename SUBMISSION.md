# Tavern Finance — Submission Notes (Gnome Tavern Hackathon)

**Status: built + verified locally. NOT yet deployed to Onyx. Deploy plan below awaits approval.
Nothing here has been submitted to DoraHacks, uploaded, or deployed anywhere.**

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

## Exact deploy plan (Onyx testnet — awaiting approval)

Chain: Onyx, chain-id `onyx-1`, RPC `https://rpc.latest.testnets.gno.land:443`,
gnoweb `https://latest.testnets.gno.land`. Min fee 1 ugnot / 1,000 gas;
storage deposit 100 ugnot / byte of deployed package.

Deployer/keeper: gnokey key **`tavern`**, address
`g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r` — balance **95.5184 GNOT** verified
on-chain 30 Nov 2026. Funding sources: the tavern key (deploy + seed) and the user's
own Adena **Account 1 (299.395171 GNOT)** as seed/player funds once live; the user
interacts from his own Adena address after deploy.

Method (same as Tavern Dice, already proven live): `gnokey` cannot reach the public RPC
from this VM, so each tx is built offline (`gnokey maketx`), signed offline
(`gnokey sign`), amino-binary encoded, and broadcast with `curl` to `broadcast_tx_commit`.

| # | Tx | Amount / args | Gas-wanted | Fee | Storage deposit (est.) |
|---|---|---|---|---|---|
| 1 | `addpkg` ale_token (`realm/ale_token/ale_token.gno`) | init mints 500,000 ALE to deployer | 25,000,000 | 25,000 ugnot | ~707,100 ugnot (7,071 B) |
| 2 | `addpkg` tavern_swap | — | 25,000,000 | 25,000 ugnot | ~1,235,400 ugnot (12,354 B) |
| 3 | `addpkg` ale_lend | — | 25,000,000 | 25,000 ugnot | ~1,520,300 ugnot (15,203 B) |
| 4 | `addpkg` mithril_vault | — | 25,000,000 | 25,000 ugnot | ~948,000 ugnot (9,480 B) |
| 5 | `call` ale_token.`Approve` | spender = swap realm `g19jaldjf7h2x6m4dkkzrj3ltqeqc905wng29aw0`, 50,000,000 (50 ALE) | 15,000,000 | 15,000 ugnot | — |
| 6 | `call` tavern_swap.`AddLiquidity` | aleIn 50,000,000, send 5,000,000ugnot (5 GNOT) | 15,000,000 | 15,000 ugnot | — |
| 7 | `call` ale_lend.`Supply` | 5,000,000, send 5,000,000ugnot (5 GNOT) | 15,000,000 | 15,000 ugnot | — |
| 8 | `call` ale_token.`Approve` | spender = vault realm `g1nwg7a8qs45q2wksla9g7zf8t24hac6elwzkylf`, 10,000,000 (10 ALE) | 15,000,000 | 15,000 ugnot | — |
| 9 | `call` mithril_vault.`Stake` | 10,000,000 (10 ALE) | 15,000,000 | 15,000 ugnot | — |

**Totals from the tavern key:** 10 GNOT seeded (5 pool + 5 lend) + ≈ 4.41 GNOT storage
deposits + ≈ 0.175 GNOT fees ≈ **14.6 GNOT** — well within the 95.5184 GNOT balance.
Gas-wanted uses the Tavern Dice lesson (its deploy took 21,502,917 gas; 8M failed
OutOfGas) plus margin over the 11.42M max call observed locally.

Post-deploy verification (before announcing): qeval `Reserves()`, `PoolStats()`,
`VaultStats()` on Onyx + gnoweb render of each realm + one live swap from the user's
Adena Account 1 (his step, his funds). Frontend needs no deploy — it is static and
already defaults to the Onyx RPC; open `frontend/index.html` (or serve the folder)
and connect Adena on chain-id `onyx-1`.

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
