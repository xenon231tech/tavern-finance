# Tavern Finance

A professional DeFi suite on the **Gno.land Onyx testnet** (chain-id `onyx-1`).
One app, three modules, all testnet-only play money:

| Module | Realm | What it does |
|---|---|---|
| **TavernSwap** | `tavern_swap` | Constant-product AMM: GNOT ↔ ALE, 0.3% fee (5/6 to LPs, 1/6 to the Vault), LP shares |
| **TavernSwap GNS** | `tavern_swap_gns` | Second AMM instance: GNOT ↔ **GNS** (GnoSwap's real token), same 0.3% fee — **DEPLOYED LIVE 30 Nov 2026** (see below) |
| **AleLend** | `ale_lend` | Supply GNOT to earn interest; borrow GNOT against ALE collateral; interest accrues per block |
| **Mithril Vault** | `mithril_vault` | Stake ALE, earn a pro-rata share of **real** swap fees sent by TavernSwap |
| **ALE token** | `ale_token` | GRC20-style token: Ale (ALE), 6 decimals, max supply 1,000,000 ALE, rate-limited faucet |

Realm paths (deployer `g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r`):

```
gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/ale_token
gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/tavern_swap
gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/tavern_swap_gns   (deployed live 30 Nov 2026)
gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/ale_lend
gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/mithril_vault
```

## GNOT / GNS pair (DEPLOYED LIVE 30 Nov 2026, ~05:14–05:22 WIB)

GNS is **GnoSwap's real governance token** on Onyx (`gno.land/r/gnoswap/gns`, 6 decimals,
150,000,000 GNS total supply) — not ours, and it has **no faucet**. The only testnet
source is the GnoSwap app: wrap GNOT → wGNOT, then swap wGNOT → GNS on the live
wGNOT/GNS pool (fee tier 3000, ~1,167 wGNOT / ~5,484 GNS liquidity, verified on-chain
30 Nov 2026; dry quote 10 wGNOT → 42.930293 GNS via `router.DrySwapRoute`).

`realm/tavern_swap_gns/` is a second TavernSwap instance with the same 0.3% fee and LP
math. One design difference, forced by the already-deployed vault being immutable:
**GNS-side swap fees stay in the pool** (reserve growth to LPs) — the Mithril Vault only
ever distributes GNOT + ALE, so a GNS cut sent there would sit unaccounted forever.
GNOT-side swaps forward the 1/6 vault cut in GNOT exactly like the ALE pool.
`Fees()` returns `(feesGnot, feesGns, vaultGnot, vaultGns)` with `vaultGns` always 0 by
design. The frontend has a pair selector (GNOT/ALE + GNOT/GNS) sharing the same Swap
and Liquidity cards, plus a GNS token card linking to GnoSwap.

**Deployed 30 Nov 2026, ~05:14–05:22 WIB (user-approved, seed at market rate):**
12 wGNOT bought on GnoSwap for **51,504,925 GNS** (router swap tx
`ccbb5c02f0f01bd4c3fa9b3a00241209e1ab36bdbc6a86c6e30cdea4876925c9`, height 1509823;
gas **128,361,888** — GnoSwap swaps cost ~128M gas, budget 200M next time), then
`addpkg tavern_swap_gns` (`d0ef7b8f…`, height 1509830), then seeded
**5 GNOT + 21,460,385 GNS** at the live market rate (1 GNOT = 4.292077 GNS, from the
DrySwapRoute quote 12 wGNOT → 51,504,925 GNS) — `AddLiquidity` tx
`44540ac4…`, height 1509847. Live state verified via qeval: Reserves
(5,000,000 GNOT, 21,460,385 GNS), TotalShares 5,000,000, deployer LP 5,000,000,
Fees (0,0,0,0); quote 0.1 GNOT → 0.419554 GNS. Realm renders HTTP 200 on gnoweb.
Deployer keeps a spare 30,044,540 GNS base. Total GNS-deploy outlay 20.4808 GNOT
(12 wrapped + 5 seed + 0.44 fees + ~3.04 storage deposits); tavern key balance
105.784356 GNOT. Full tx table in SUBMISSION.md.

## Honest limits (read first)

- **Testnet only.** GNOT, ALE and GNS here have no monetary value. No yield is promised anywhere.
- **Vault APY is computed from real fees accrued** (0 until fees exist; annualisation only after 1,000 blocks since the first fee, so a few blocks of fees never print a silly number). It describes the past, not the future.
- **Liquidation is NOT implemented** (deferred to v2). An under-collateralised lend position cannot be liquidated by the protocol today. Borrow responsibly.
- **The ALE price feed is a manual owner-set value** (default 0.1 GNOT/ALE), a testnet placeholder, not a real oracle.
- **Fees that arrive at the vault while nobody is staked wait**, and are assigned to the first stakers who arrive afterwards (documented rule).
- Lend borrow rates are a demo curve (~50–250% APR); 10% of interest goes to the reserve, 90% to suppliers.
- **GNS is GnoSwap's token, not ours.** The GNS pool takes no GNS-side vault cut (see the
  GNOT/GNS section above): the deployed vault can only distribute GNOT + ALE, so GNS-side
  fees stay in the pool for LPs. The pair is LIVE since 30 Nov ~05:22 WIB.

## Run locally

```sh
export PATH=$HOME/go1.25/bin:$HOME/go/bin:$PATH
cd ~/workspace/gnome-tavern-defi
gnodev ./realm/ale_token ./realm/tavern_swap ./realm/tavern_swap_gns ./realm/ale_lend ./realm/mithril_vault
# frontend (separate shell):
cd frontend && python3 -m http.server 8000
# open http://127.0.0.1:8000/?rpc=http://127.0.0.1:26657
```

The local gnodev run needs a stand-in GNS token because the real GNS realm lives on
Onyx, not locally: `e2e/gns_standin/gns.gno` registers under the same grc20reg key
(`gno.land/r/gnoswap/gns.GNS`) so the pool resolves it exactly as on chain. It is a
**local e2e stand-in only — NEVER deploy it to Onyx**. The e2e script
(`e2e/run-e2e.py`) starts gnodev itself with all 6 realm dirs and runs the full
GNS-pair flow; see its output for the exact numbers.

The frontend reads live state via RPC `abci_query` `vm/qeval` and writes via the
Adena wallet extension (`DoContract`, `/vm.m_call`). It uses `getAdena()` — never a
local helper named `adena` (Adena injects its own `window.adena` and would overwrite it).

## Verification (30 Nov 2026, local gnodev)

- `gno fmt -diff` clean, `gno lint` exit 0, `gno test` **26/26 pass** (6 ale_token, 5 tavern_swap, 5 tavern_swap_gns, 6 ale_lend, 4 mithril_vault).
- Full local e2e: **ALL E2E CHECKS PASSED** (end height 243). Exact numbers:
  - Faucet → 100,000,000 ALE base; TotalSupply 500,100,000,000 base.
  - Lend: supply 5,000,000 ugnot, collateral 30,000,000 ALE base, borrow 1,450,000 (HF 103) → 202 blocks at rate 216/1e9 → interest **63** ugnot (debt 1,450,063) → repay in full, supply balance 5,000,056, reserve 6.
  - Vault: stake 10,000,000 ALE → pending (0,0) with zero fees → claim (0,0).
  - Swap: add liquidity 5,000,000 + 50,000,000 → 5,000,000 shares; GNOT→ALE 100,000 in → **977,508** out (vault cut 50 ugnot, fee 300); ALE→GNOT 1,000,000 in → **101,653** out (vault cut 500 ALE, fee 3,000); vault claims (50, 0) then (0, 500); remove 2,500,000 shares → **(2,499,148, 25,010,996)**.
  - GNS pair (e2e/run-e2e.py, **24/24 checks passed**, stand-in GNS token): faucet → 100,000,000 GNS base; AddLiquidity 5,000,000 ugnot + 50,000,000 GNS → **5,000,000 shares**; GNOT→GNS 100,000 in → **977,508** out; GNS→GNOT 1,000,000 in → **101,653** out (GNS reserve grew by the full 1,000,000 — no vault cut, by design); vault bank balance **50 ugnot**, vault GNS balance **0**; RemoveLiquidity 2,500,000 shares → **(2,499,148, 25,011,246)**. Gas 5.4M–10.5M per call, so gas-wanted 15,000,000 is safe.
  - Gas observed per call: 4.8M–11.4M (cross-realm GRC20 calls are the expensive ones; 8M gas-wanted is NOT enough).
- Frontend screenshots against the live local chain state in `docs/` (`swap.png`, `swap-quote.png`, `lend.png`, `vault.png`) — on-screen numbers match the chain state above. GNS pair: `docs/swap-gns.png` (GNS pair selected: pool 5.09995 GNOT / 49.022492 GNS, 1 swap, fees 0.0003 GNOT / 0 GNS, vault cut 0.00005 GNOT / 0 GNS, GNS card total supply 500,100) and `docs/swap-gns-quote.png` (0.1 GNOT → 0.939975 GNS, min-out 0.935275).

## Deployed LIVE on Onyx testnet (30 Nov 2026, ~04:10–04:23 WIB)

All 4 realms deployed + seeded. Deployer/keeper: the `tavern` gnokey key
(`g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r`). Balance before: 95.5184 GNOT;
after: **73.9807 GNOT** (sequence 14). Total outlay **21.5377 GNOT** — higher than the
14.6 estimate because storage deposits ran ~2.6× the estimate (11.32 GNOT actual vs
4.41 estimated; the deposit lands tens of blocks after the deploy block). Fees only
0.22 GNOT. The 10 GNOT seed is NOT spent: 5 GNOT sits in the swap pool (deployer holds
5,000,000 LP shares) and 5 GNOT in the lend pool (deployer supply balance 5,000,000),
both recoverable via RemoveLiquidity / Withdraw.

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

Live state verified via qeval on Onyx: Swap Reserves (5,000,000 GNOT, 50,000,000 ALE),
TotalShares 5,000,000, Fees (0,0,0,0); Lend PoolStats supplied 5,000,000 / borrowed 0 /
cash 5,000,000; Vault VaultStats staked 10,000,000; ALE TotalSupply 500,000,000,000 base;
deployer ALE balance 499,940,000,000 (500,000 − 50 swap − 10 vault). All 4 realms render
HTTP 200 on gnoweb: `https://latest.testnets.gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/{ale_token,tavern_swap,ale_lend,mithril_vault}`.

### GNOT/GNS pair — deployed LIVE 30 Nov 2026, ~05:14–05:22 WIB

| # | Tx | Hash | Height | Gas used / wanted |
|---|---|---|---|---|
| 1 | `call` wugnot.`Deposit` `-send 12000000ugnot` → 12 wGNOT | `822636cc08737e8f6e391b841be6b552221f2204a1bed59f7e70a98246b11796` | 1509761 | 9,648,623 / 15,000,000 |
| 2 | `call` wugnot.`Approve` (router, 12,000,000) — retry; first attempt reverted on arg count (`-args` does not split on spaces; use repeated `-args` flags) | `e89c156ffae119e3d1e97c76c663d0078630930c07fa4e40ae7948c9ec30897b` | 1509779 | 7,156,721 / 15,000,000 |
| 3 | `call` router.`ExactInSingleSwapRoute` 12 wGNOT → **51,504,925 GNS** (minOut 51,000,000) | `ccbb5c02f0f01bd4c3fa9b3a00241209e1ab36bdbc6a86c6e30cdea4876925c9` | 1509823 | **128,361,888 / 200,000,000** |
| 4 | `addpkg` tavern_swap_gns | `d0ef7b8f1a69bb9daf6694a76de9a469c78e144303b15b220b7a7fe3b9cad97a` | 1509830 | 28,931,719 / 35,000,000 |
| 5 | `call` gns.`Approve` (pool, 21,460,385) | `ca59a28db1bd331bf6b6323608e85497cef61c31a7821655e827a6e50b33c9b0` | 1509834 | 6,426,875 / 15,000,000 |
| 6 | `call` tavern_swap_gns.`AddLiquidity(21460385)` `-send 5000000ugnot` (retry; first attempt OutOfGas at 15M) | `44540ac438e6d8d73e607696b2865042d88a6def6e812548c81c45449d4d107f` | 1509847 | 15,540,978 / 25,000,000 |

Seeded at the live market rate: 5 GNOT + 21,460,385 GNS (1 GNOT = 4.292077 GNS, from
the DrySwapRoute quote 12 wGNOT → 51,504,925 GNS). Live state verified via qeval:
Reserves (5,000,000 GNOT, 21,460,385 GNS), TotalShares 5,000,000, deployer LP
5,000,000, Fees (0,0,0,0); quote 0.1 GNOT → 0.419554 GNS. GnoSwap swaps cost ~128M
gas — budget 200M gas-wanted for router swaps. Total GNS-deploy outlay 20.4808 GNOT
(12 wrapped + 5 seed + 0.44 fees + ~3.04 storage deposits); tavern key balance
105.784356 GNOT after (sequence 27).

Deploy notes: `gnokey` cannot reach the public RPC from this VM, so each tx was built
offline (`gnokey maketx` + `sign`, account 3536), amino-binary encoded, and broadcast via
`curl` POST JSON-RPC `broadcast_tx_commit` — GET broadcast fails with an empty reply for
txs over ~16KB. Realm addresses verified against the chain derivation
(sha256("pkgPath:"+path)[:20], bech32 hrp "g"). The user's own Adena Account 1
(**299.395171 GNOT**) is the player fund once live.

## Layout

```
realm/ale_token/      ALE GRC20 token + tests
realm/tavern_swap/    AMM (GNOT/ALE) + tests
realm/tavern_swap_gns/ AMM (GNOT/GNS) + tests — DEPLOYED LIVE 30 Nov 2026
realm/ale_lend/       lending pool + tests
realm/mithril_vault/  fee-sharing vault + tests
e2e/                  local gnodev e2e script + GNS stand-in token (local only)
frontend/             index.html, style.css, app.js (static, no build step)
docs/                 Playwright screenshots vs local gnodev state
README.md  SUBMISSION.md  gnowork.toml
```
