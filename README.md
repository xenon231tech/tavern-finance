# Tavern Finance

A professional DeFi suite on the **Gno.land Onyx testnet** (chain-id `onyx-1`).
One app, three modules, all testnet-only play money:

| Module | Realm | What it does |
|---|---|---|
| **TavernSwap** | `tavern_swap` | Constant-product AMM: GNOT ↔ ALE, 0.3% fee (5/6 to LPs, 1/6 to the Vault), LP shares |
| **AleLend** | `ale_lend` | Supply GNOT to earn interest; borrow GNOT against ALE collateral; interest accrues per block |
| **Mithril Vault** | `mithril_vault` | Stake ALE, earn a pro-rata share of **real** swap fees sent by TavernSwap |
| **ALE token** | `ale_token` | GRC20-style token: Ale (ALE), 6 decimals, max supply 1,000,000 ALE, rate-limited faucet |

Realm paths (deployer `g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r`):

```
gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/ale_token
gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/tavern_swap
gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/ale_lend
gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/mithril_vault
```

## Honest limits (read first)

- **Testnet only.** GNOT and ALE here have no monetary value. No yield is promised anywhere.
- **Vault APY is computed from real fees accrued** (0 until fees exist; annualisation only after 1,000 blocks since the first fee, so a few blocks of fees never print a silly number). It describes the past, not the future.
- **Liquidation is NOT implemented** (deferred to v2). An under-collateralised lend position cannot be liquidated by the protocol today. Borrow responsibly.
- **The ALE price feed is a manual owner-set value** (default 0.1 GNOT/ALE), a testnet placeholder, not a real oracle.
- **Fees that arrive at the vault while nobody is staked wait**, and are assigned to the first stakers who arrive afterwards (documented rule).
- Lend borrow rates are a demo curve (~50–250% APR); 10% of interest goes to the reserve, 90% to suppliers.

## Run locally

```sh
export PATH=$HOME/go1.25/bin:$HOME/go/bin:$PATH
cd ~/workspace/gnome-tavern-defi
gnodev ./realm/ale_token ./realm/tavern_swap ./realm/ale_lend ./realm/mithril_vault
# frontend (separate shell):
cd frontend && python3 -m http.server 8000
# open http://127.0.0.1:8000/?rpc=http://127.0.0.1:26657
```

The frontend reads live state via RPC `abci_query` `vm/qeval` and writes via the
Adena wallet extension (`DoContract`, `/vm.m_call`). It uses `getAdena()` — never a
local helper named `adena` (Adena injects its own `window.adena` and would overwrite it).

## Verification (30 Nov 2026, local gnodev)

- `gno fmt -diff` clean, `gno lint` exit 0, `gno test` **21/21 pass** (6 ale_token, 5 tavern_swap, 6 ale_lend, 4 mithril_vault).
- Full local e2e: **ALL E2E CHECKS PASSED** (end height 243). Exact numbers:
  - Faucet → 100,000,000 ALE base; TotalSupply 500,100,000,000 base.
  - Lend: supply 5,000,000 ugnot, collateral 30,000,000 ALE base, borrow 1,450,000 (HF 103) → 202 blocks at rate 216/1e9 → interest **63** ugnot (debt 1,450,063) → repay in full, supply balance 5,000,056, reserve 6.
  - Vault: stake 10,000,000 ALE → pending (0,0) with zero fees → claim (0,0).
  - Swap: add liquidity 5,000,000 + 50,000,000 → 5,000,000 shares; GNOT→ALE 100,000 in → **977,508** out (vault cut 50 ugnot, fee 300); ALE→GNOT 1,000,000 in → **101,653** out (vault cut 500 ALE, fee 3,000); vault claims (50, 0) then (0, 500); remove 2,500,000 shares → **(2,499,148, 25,010,996)**.
  - Gas observed per call: 4.8M–11.4M (cross-realm GRC20 calls are the expensive ones; 8M gas-wanted is NOT enough).
- Frontend screenshots against the live local chain state in `docs/` (`swap.png`, `swap-quote.png`, `lend.png`, `vault.png`) — on-screen numbers match the chain state above.

## Deploy plan (Onyx testnet — NOT executed; awaiting approval)

See `SUBMISSION.md` for the exact ordered tx list (4 × `addpkg` at gas-wanted 25,000,000,
then seed calls at 15,000,000). Deployer/keeper: the `tavern` gnokey key
(`g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r`, **95.5184 GNOT** verified on-chain 30 Nov 2026).
Seed cost ≈ 10 GNOT + ≈ 4.41 GNOT storage deposits + ≈ 0.19 GNOT fees ≈ **14.6 GNOT**.
The user's own Adena Account 1 (**299.395171 GNOT**) is the seed/player fund once live.
Deploy uses the offline `gnokey maketx` + `sign` + `curl broadcast_tx_commit` route
(gnokey cannot reach the public RPC from this VM).

## Layout

```
realm/ale_token/      ALE GRC20 token + tests
realm/tavern_swap/    AMM + tests
realm/ale_lend/       lending pool + tests
realm/mithril_vault/  fee-sharing vault + tests
frontend/             index.html, style.css, app.js (static, no build step)
docs/                 Playwright screenshots vs local gnodev state
README.md  SUBMISSION.md  gnowork.toml
```
