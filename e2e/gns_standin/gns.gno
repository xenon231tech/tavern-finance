// Package gns is a LOCAL E2E STAND-IN for the real GnoSwap GNS token
// realm (gno.land/r/gnoswap/gns on Onyx). It exists ONLY so the
// tavern_swap_gns pool can be exercised end-to-end on a local gnodev,
// where the real GNS realm is not deployed. It registers under the
// SAME grc20reg key ("gno.land/r/gnoswap/gns.GNS") so the pool resolves
// it exactly as it will on chain. NEVER deploy this stand-in to Onyx:
// the real GNS there is GnoSwap's token (initial mint 100M to ADMIN,
// no faucet). Local throwaway only — play money, no value.
//
// GNS is a GRC20 token built on the canonical gno.land/p/nt/grc20/v0
// package, the same pattern as gno.land/r/demo/defi/foo20:
//   - grc20.NewToken creates the token and its private ledger.
//   - The ledger's CallerTeller backs the user-facing Transfer /
//     Approve / TransferFrom functions.
//   - The token is registered in gno.land/r/nt/grc20reg/v0 so other
//     realms can find it by key without importing this realm:
//     "gno.land/r/gnoswap/gns.GNS"
//
// Supply: 6 decimals (1 GNS = 1,000,000 base units), hard cap
// 1,000,000 GNS. 500,000 GNS are minted to the deployer at init; the
// rest of the headroom is for owner minting and the faucet.
//
// The Faucet hands out 100 GNS per call, at most once per 100 blocks
// per address, so anyone can try the swap demo without asking the
// deployer for tokens. It is testnet play money only.
//
// Security notes (see docs/resources/gno-security-guide.md):
//   - Payment-taking functions are not present here; minting is
//     owner-only and guarded by cur.Previous().Address().
//   - Getters return values, never pointers to internal state; the
//     private ledger is never exported.
//   - Render shows only numbers and bech32 addresses.
package gns

import (
	"strconv"
	"strings"

	"chain/runtime"

	"gno.land/p/nt/grc20/v0"
	"gno.land/r/nt/grc20reg/v0"
)

// Token constants. 1 GNS = 1,000,000 base units.
const (
	decimals      = 6
	unit          = int64(1000000) // base units per GNS
	maxSupply     = int64(1000000) * unit
	initialSupply = int64(500000) * unit
	faucetAmount  = int64(100) * unit
	faucetBlocks  = int64(100) // blocks between faucet claims per address
)

// TokenKey is the grc20reg lookup key for GNS — the same key the
// real GnoSwap token registers under on Onyx.
const TokenKey = "gno.land/r/gnoswap/gns.GNS"

var (
	// Token is the public handle on GNS. Other realms read it through
	// the registry; the ledger stays private so only this realm can
	// mint or burn.
	Token         *grc20.Token
	privateLedger *grc20.PrivateLedger
	userTeller    grc20.Teller

	owner       address
	totalMinted int64
	lastFaucet  map[address]int64 // caller -> block height of last claim
)

func init(cur realm) {
	Token, privateLedger = grc20.NewToken("GnoSwap", "GNS", decimals, 0, cur)
	userTeller = privateLedger.CallerTeller()
	lastFaucet = make(map[address]int64)
	owner = cur.Previous().Address()
	// During `gno test` package init there is no deploying caller, so
	// the owner is empty and the initial mint is skipped; tests mint
	// explicitly. On chain, AddPkg always has a deployer as Previous.
	if owner != address("") {
		mintInitial(owner)
	}
	grc20reg.Register(cross(cur), Token, "")
}

// mintInitial mints the initial supply to the deployer. It is the only
// place the initial supply is created.
func mintInitial(to address) {
	if err := privateLedger.Mint(to, initialSupply); err != nil {
		panic(err.Error())
	}
	totalMinted = initialSupply
}

// Name returns the token name.
func Name() string { return Token.GetName() }

// Symbol returns the token symbol.
func Symbol() string { return Token.GetSymbol() }

// Decimals returns the token decimals.
func Decimals() int { return Token.GetDecimals() }

// TotalSupply returns the circulating GNS supply in base units.
func TotalSupply() int64 { return Token.TotalSupply() }

// MaxSupply returns the hard minting ceiling in base units.
func MaxSupply() int64 { return maxSupply }

// TotalMinted returns the cumulative amount ever minted in base units.
func TotalMinted() int64 { return totalMinted }

// BalanceOf returns the GNS balance of an address in base units.
func BalanceOf(ownerAddr address) int64 { return Token.BalanceOf(ownerAddr) }

// Allowance returns how much spender may draw from ownerAddr.
func Allowance(ownerAddr, spender address) int64 {
	return Token.Allowance(ownerAddr, spender)
}

// Owner returns the deployer address (mint authority).
func Owner() address { return owner }

// Transfer moves the caller's GNS to another address.
func Transfer(cur realm, to address, amount int64) {
	checkErr(userTeller.Transfer(0, cur, to, amount))
}

// Approve lets spender draw up to amount of the caller's GNS.
func Approve(cur realm, spender address, amount int64) {
	checkErr(userTeller.Approve(0, cur, spender, amount))
}

// TransferFrom moves amount GNS from one address to another, spending
// the caller's allowance.
func TransferFrom(cur realm, from, to address, amount int64) {
	checkErr(userTeller.TransferFrom(0, cur, from, to, amount))
}

// Burn destroys amount of the caller's own GNS.
func Burn(cur realm, amount int64) {
	caller := cur.Previous().Address()
	checkErr(privateLedger.Burn(caller, amount))
}

// Mint mints amount GNS to an address. Owner only, capped by maxSupply.
func Mint(cur realm, to address, amount int64) {
	if cur.Previous().Address() != owner {
		panic("only the owner can mint")
	}
	if amount <= 0 {
		panic("mint a positive amount")
	}
	if totalMinted+amount > maxSupply {
		panic("mint would exceed the max supply")
	}
	checkErr(privateLedger.Mint(to, amount))
	totalMinted += amount
}

// Faucet mints 100 GNS to the caller, at most once per 100 blocks per
// address. Testnet demo helper; the minted amount counts against the
// max supply.
func Faucet(cur realm) {
	if !cur.Previous().IsUserCall() {
		panic("Faucet must be called directly by a user")
	}
	caller := cur.Previous().Address()
	height := runtime.ChainHeight()
	if last, ok := lastFaucet[caller]; ok && height-last < faucetBlocks {
		panic("faucet cooldown: wait 100 blocks between claims")
	}
	if totalMinted+faucetAmount > maxSupply {
		panic("faucet exhausted: max supply reached")
	}
	checkErr(privateLedger.Mint(caller, faucetAmount))
	totalMinted += faucetAmount
	lastFaucet[caller] = height
}

// Render renders the realm for gnoweb. Only numbers and bech32
// addresses are shown; no user-supplied text is ever rendered.
func Render(path string) string {
	var b strings.Builder
	b.WriteString("# GnoSwap (GNS) — LOCAL E2E STAND-IN, not the real GNS realm\n\n")
	b.WriteString("Stand-in for local gnodev testing only. Testnet play money only — no value, no promises.\n\n")
	b.WriteString("Symbol: GNS · Decimals: " + strconv.Itoa(decimals) + "\n\n")
	b.WriteString("Total supply: " + strconv.FormatInt(Token.TotalSupply(), 10) + " base units\n")
	b.WriteString("Max supply: " + strconv.FormatInt(maxSupply, 10) + " base units\n")
	b.WriteString("Total minted: " + strconv.FormatInt(totalMinted, 10) + " base units\n\n")
	b.WriteString("## Use it\n\n")
	b.WriteString("- `Transfer(to, amount)` / `Approve(spender, amount)` / `TransferFrom(from, to, amount)`\n")
	b.WriteString("- `Faucet()` — 100 GNS per call, once per 100 blocks per address\n")
	b.WriteString("- `BalanceOf(address)` — GNS balance in base units (1 GNS = 1,000,000)\n")
	return b.String()
}

func checkErr(err error) {
	if err != nil {
		panic(err.Error())
	}
}
