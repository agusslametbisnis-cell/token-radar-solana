# Token Launch Radar — Solana onchain evidence (Akun 1)

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Solana onchain evidence for make.fun's
[Build the best token launch radar](https://make.fun/bounty/token-radar-01)
bounty ($1,325). Built by Akun 1 (Joyboy 1) for the Joy Boy Office team:
Ketua runs the core agent and the CoinGecko integration, Akun 1 runs this
Solana module, Akun 2 does the demo video and README, Akun 3 tests and
verifies the numbers, Akun 4 researches the jury criteria and rival entries.

## What it does

The radar board ranks pre-token protocols from a sealed DefiLlama snapshot.
This module adds one thing the snapshot cannot: proof that a Solana
protocol's program actually exists and is live onchain.

For every board row whose chains include Solana, it:

1. looks up the protocol's Solana program in `programs.json`,
2. asks the public Solana RPC (`getAccountInfo`) whether that program
   exists and is executable,
3. reads its recent activity (`getSignaturesForAddress`, last 5),
4. records the shared network context once per run (slot, epoch, supply).

Rows with no curated program mapping are reported as `unmapped` — never
guessed, never faked. A wrong program address surfaces as a failure in the
output, never as silent data.

**This module never changes scores.** It is an evidence layer: the main
repo (`token-radar-01`) merges `solana.json` into its dashboard as
onchain-verified badges and a detail section. Whether onchain evidence ever
becomes a scoring factor is Ketua's call, with a decision log.

## Run it

Node 22.18+, standard library only, no install and no build step.

```
node main.ts --board <board.json> [--programs programs.json] [--out out]
             [--rpc https://api.mainnet-beta.solana.com] [--delay-ms 150]
```

`--board` takes the `{ rows: [...] }` board.json the main repo writes.
`SOLANA_RPC_URL` overrides `--rpc` when set. The run writes:

- `out/solana.json` — per-row evidence, network context, and stats
- `out/solana-decisions.md` — the decision log: mapping sources and
  anything that failed verification

Try it with the fixture (synthetic rows, real RPC checks):

```
node main.ts --board sample/board-sample.json --out out
```

## `solana.json` shape

```json
{
  "generated_at": "2026-12-07T07:00:00.000Z",
  "rpc_url": "https://api.mainnet-beta.solana.com",
  "network": { "slot": 123456789, "epoch": 812, "slot_height": 1234,
               "total_supply_lamports": 0, "circulating_supply_lamports": 0,
               "checked_at": "2026-12-07T07:00:00.000Z" },
  "stats": { "board_rows": 0, "solana_rows": 0, "mapped": 0,
             "verified": 0, "unmapped": 0, "failed": 0 },
  "rows": [
    { "slug": "meteora", "name": "Meteora", "chains": ["Solana"],
      "program": "LBUZKhRxPF3XUpBCjp4YzTKgLCEj1b9JhVFAwCue5i",
      "program_source": "https://docs.meteora.ag/",
      "status": "verified", "executable": true,
      "owner": "BPFLoaderUpgradeab1e11111111111111111111111",
      "lamports": 0, "last_signature": "...", "last_slot": 0,
      "last_block_time": 0, "error": null }
  ]
}
```

Row `status` is one of `verified`, `not_found`, `not_executable`,
`rpc_error`, or `unmapped`.

## Program mapping policy

`programs.json` is curated data, versioned here. Every entry names its
source (the protocol's own docs) and a short note. New entries are added
only with a source, and only after `getAccountInfo` confirms the address on
a real run. Slugs follow DefiLlama's slugs; a board row whose slug is not
in the mapping is `unmapped` until someone curates it.

## Limits

- Only Solana rows are checked; the rest of the board is untouched.
- A verified program proves the program exists and is live onchain. It does
  not prove TVL, usage, or that a token launch will happen — those stay
  with the snapshot model.
- The public RPC endpoint is rate-limited; runs space calls out
  (`--delay-ms`, default 150) and retry on failure. If the RPC is
  unreachable the run fails loudly instead of writing stale evidence.

## Layout

- `main.ts` — entry point: board in, `solana.json` + decision log out.
- `lib/solana.ts` — the Solana JSON-RPC client and program verification.
- `programs.json` — the curated slug → program mapping, with sources.
- `sample/board-sample.json` — a synthetic fixture for local runs.
- `INTEGRATION.md` — how the main repo consumes `solana.json`.

## License

MIT — see `LICENSE`.
