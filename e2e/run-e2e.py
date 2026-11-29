#!/usr/bin/env python3
"""TavernSwap GNS pair — local gnodev e2e.

Seeds the GNOT/GNS pool (against a LOCAL GNS stand-in realm, see
e2e/gns_standin/gns.gno — never deploy the stand-in to Onyx), swaps
both directions, removes liquidity, and checks the fee math exactly,
including the design rule that NO GNS fee cut ever reaches the
Mithril Vault (the deployed vault only distributes GNOT + ALE).

Usage:
  1. Create a throwaway key (once):
       printf 'test1234\\ntest1234\\n' | gnokey add e2egns \\
         --insecure-password-stdin --nobackup
  2. Run this script from ~/workspace/gnome-tavern-defi:
       python3 e2e/run-e2e.py
  It starts gnodev itself (premining the e2e key), runs the calls,
  prints PASS/FAIL per check, and stops gnodev at the end.
"""
import base64
import hashlib
import json
import subprocess
import sys
import time
import urllib.parse
import urllib.request

WS = "/home/hatch/workspace/gnome-tavern-defi"
KEY = "e2egns"
KEY_ADDR = "g1n7geg7d7cy28su46e3e0hl3awea74ymhje40u7"
KEY_PASS = "test1234"
RPC = "http://127.0.0.1:26657"
GNS_POOL = "gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/tavern_swap_gns"
GNS_TOKEN = "gno.land/r/gnoswap/gns"
VAULT = "gno.land/r/g1wxpdsh7kt77eg4pm4wc2jx9lm5q5afnx6y053r/mithril_vault"
VAULT_ADDR = "g1nwg7a8qs45q2wksla9g7zf8t24hac6elwzkylf"

# bech32 (BIP-173) encode, hrp "g" — same derivation the chain uses
# for realm addresses: sha256("pkgPath:"+path)[:20].
CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"


def bech32_polymod(values):
    chk = 1
    gen = [0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3]
    for v in values:
        b = chk >> 25
        chk = ((chk & 0x1FFFFFF) << 5) ^ v
        for i in range(5):
            if (b >> i) & 1:
                chk ^= gen[i]
    return chk


def bech32_create_checksum(hrp, data):
    values = [ord(x) >> 5 for x in hrp] + [0] + [ord(x) & 31 for x in hrp] + data
    polymod = bech32_polymod(values + [0, 0, 0, 0, 0, 0]) ^ 1
    return [(polymod >> 5 * (5 - i)) & 31 for i in range(6)]


def convertbits(data, frombits, tobits, pad=True):
    acc, bits, ret = 0, 0, []
    maxv = (1 << tobits) - 1
    for value in data:
        acc = (acc << frombits) | value
        bits += frombits
        while bits >= tobits:
            bits -= tobits
            ret.append((acc >> bits) & maxv)
    if pad and bits:
        ret.append((acc << (tobits - bits)) & maxv)
    return ret


def realm_addr(path):
    h = hashlib.sha256(("pkgPath:" + path).encode()).digest()[:20]
    data = convertbits(h, 8, 5)
    return "g1" + "".join(CHARSET[d] for d in data + bech32_create_checksum("g", data))


POOL_ADDR = realm_addr(GNS_POOL)


def qeval(expr):
    data = urllib.parse.quote(base64.b64encode(expr.encode()).decode())
    for _ in range(5):
        try:
            with urllib.request.urlopen(
                f"{RPC}/abci_query?path=vm/qeval&data={data}", timeout=30
            ) as r:
                j = json.load(r)
            resp = j["result"]["response"]
            if resp.get("ResponseBase", {}).get("Error"):
                return "ERR " + (resp["ResponseBase"].get("Log", "") or "")[:200]
            raw = resp["ResponseBase"]["Data"] if "ResponseBase" in resp else resp.get("Data")
            return base64.b64decode(raw).decode()
        except Exception:
            time.sleep(2)
    return "ERR rpc"


def ints(s):
    import re

    return [int(m) for m in re.findall(r"(-?\d+) int64", s)]


def call(pkgpath, func, args, send=""):
    cmd = [
        "/home/hatch/go/bin/gnokey", "maketx", "call",
        "-pkgpath", pkgpath, "-func", func,
        "-gas-fee", "15000ugnot", "-gas-wanted", "15000000",
        "-send", send, "-chainid", "dev",
        "-remote", RPC, "-insecure-password-stdin", KEY_ADDR,
    ]
    for a in args:
        cmd += ["-args", a]
    p = subprocess.run(cmd, input=(KEY_PASS + "\n").encode(),
                       capture_output=True, timeout=120)
    out = (p.stdout + p.stderr).decode(errors="ignore")
    return p.returncode, out


def first_int(out):
    import re

    m = re.search(r"\((-?\d+) int64\)", out)
    return int(m.group(1)) if m else None


def check(name, got, want):
    ok = got == want
    print(f"  {'PASS' if ok else 'FAIL'} {name}: got {got}, want {want}")
    return ok


def main():
    print(f"GNS pool realm address (derived): {POOL_ADDR}")
    gnodev = subprocess.Popen(
        ["/home/hatch/go/bin/gnodev", "./realm/ale_token", "./realm/tavern_swap",
         "./realm/ale_lend", "./realm/mithril_vault",
         "./realm/tavern_swap_gns", "./e2e/gns_standin",
         "-add-account", f"{KEY_ADDR}=1000000000000ugnot"],
        cwd=WS, stdout=open("/tmp/e2e-gnodev.log", "w"),
        stderr=subprocess.STDOUT, env={
            "PATH": "/home/hatch/go/bin:/home/hatch/go1.25/bin:/usr/local/bin:/usr/bin:/bin",
            "HOME": "/home/hatch"})
    try:
        for _ in range(30):
            try:
                with urllib.request.urlopen(f"{RPC}/status", timeout=5) as r:
                    if json.load(r)["result"]["sync_info"]["latest_block_height"] >= "1":
                        break
            except Exception:
                time.sleep(2)
        else:
            print("FAIL gnodev did not come up; see /tmp/e2e-gnodev.log")
            return 1
        print("gnodev up")
        ok = True

        # 1. Faucet: 100 GNS to the e2e key.
        print("== faucet ==")
        rc, out = call(GNS_TOKEN, "Faucet", [])
        print("   rc", rc, "|", out.splitlines()[0] if out else "")
        ok &= check("faucet rc", rc, 0)
        bal = ints(qeval(f'{GNS_TOKEN}.BalanceOf("{KEY_ADDR}")'))
        ok &= check("GNS balance after faucet", bal, [100_000_000])

        # 2. Approve the GNS pool, seed 5 GNOT + 50 GNS.
        print("== seed pool ==")
        rc, out = call(GNS_TOKEN, "Approve", [POOL_ADDR, "50000000"])
        ok &= check("approve rc", rc, 0)
        rc, out = call(GNS_POOL, "AddLiquidity", ["50000000"], send="5000000ugnot")
        shares = first_int(out)
        ok &= check("addliq rc", rc, 0)
        ok &= check("shares minted", shares, 5_000_000)
        ok &= check("reserves", ints(qeval(f"{GNS_POOL}.Reserves()")),
                    [5_000_000, 50_000_000])

        # 3. Swap GNOT -> GNS (quote first, then execute).
        print("== swap GNOT -> GNS ==")
        quote = ints(qeval(f"{GNS_POOL}.QuoteGnotToGns(100000)"))
        ok &= check("quote 0.1 GNOT", quote, [977_508])
        rc, out = call(GNS_POOL, "SwapGnotForGns", ["0"], send="100000ugnot")
        got = first_int(out)
        ok &= check("swap rc", rc, 0)
        ok &= check("swap out", got, 977_508)
        ok &= check("reserves after swap",
                    ints(qeval(f"{GNS_POOL}.Reserves()")), [5_099_950, 49_022_492])
        ok &= check("fees (gnot, gns, vaultGnot, vaultGns)",
                    ints(qeval(f"{GNS_POOL}.Fees()")), [300, 0, 50, 0])
        ok &= check("swap stats",
                    ints(qeval(f"{GNS_POOL}.SwapStats()")), [1, 100_000, 0])

        # 4. Swap GNS -> GNOT (quote first, then execute).
        print("== swap GNS -> GNOT ==")
        quote = ints(qeval(f"{GNS_POOL}.QuoteGnsToGnot(1000000)"))
        print("   quote 1 GNS ->", quote)
        rc, out = call(GNS_TOKEN, "Approve", [POOL_ADDR, "1000000"])
        ok &= check("approve rc", rc, 0)
        rc, out = call(GNS_POOL, "SwapGnsForGnot", ["1000000", "0"])
        got = first_int(out)
        ok &= check("swap rc", rc, 0)
        ok &= check("swap out == quote", got, quote[0] if quote else None)
        g, a = ints(qeval(f"{GNS_POOL}.Reserves()"))
        print(f"   reserves now: GNOT {g}, GNS {a}")
        ok &= check("GNS reserve grew by full 1,000,000 (no vault cut)",
                    a, 49_022_492 + 1_000_000)
        ok &= check("fees after GNS swap",
                    ints(qeval(f"{GNS_POOL}.Fees()")), [300, 3000, 50, 0])

        # 5. Vault received the GNOT cut but ZERO GNS.
        print("== vault cut check ==")
        with urllib.request.urlopen(
            f"{RPC}/abci_query?path=bank/balances/{VAULT_ADDR}", timeout=30
        ) as r:
            j = json.load(r)
        bal_b64 = j["result"]["response"]["ResponseBase"]["Data"]
        vbal = base64.b64decode(bal_b64).decode()
        print("   vault bank balance:", vbal)
        ok &= check("vault ugnot balance (50 cut)", "50ugnot" in vbal, True)
        ok &= check("vault GNS balance (must be 0)",
                    ints(qeval(f'{GNS_TOKEN}.BalanceOf("{VAULT_ADDR}")')), [0])

        # 6. Remove half the shares. Expected: reserves before removal are
        # (4,998,297, 50,022,492) with 5,000,000 shares; removing
        # 2,500,000 returns (2,499,148, 25,011,246) and leaves
        # (2,499,149, 25,011,246) + 2,500,000 shares.
        print("== remove liquidity ==")
        rc, out = call(GNS_POOL, "RemoveLiquidity", ["2500000"])
        print("   rc", rc, "|", out.splitlines()[0] if out else "")
        ok &= check("remove rc", rc, 0)
        outs = ints(out)
        ok &= check("remove returns (gnot, gns)", outs[:2], [2_499_148, 25_011_246])
        g, a = ints(qeval(f"{GNS_POOL}.Reserves()"))
        sh = ints(qeval(f"{GNS_POOL}.TotalShares()"))
        print(f"   reserves now: GNOT {g}, GNS {a}; shares {sh}")
        ok &= check("shares left", sh, [2_500_000])
        ok &= check("reserves after removal", [g, a], [2_499_149, 25_011_246])
        print("ALL E2E CHECKS PASSED" if ok else "SOME CHECKS FAILED")
        return 0 if ok else 1
    finally:
        gnodev.terminate()
        try:
            gnodev.wait(timeout=10)
        except Exception:
            gnodev.kill()


if __name__ == "__main__":
    sys.exit(main())
