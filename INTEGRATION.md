# Integrating solana.json into token-radar-01

This module is deliberately separate from the entry repo: Akun 1 owns the
Solana evidence, Ketua owns the merge. The contract between the two repos
is the `solana.json` file this module writes.

## The merge (Ketua)

1. Run this module against the board the main repo produced:
   ```
   node main.ts --board <path to board.json> --out <path to out dir>
   ```
   The output dir is the same one `token-radar-01`'s `main.ts` writes
   (`board.json`, `data.js`, `dashboard/`, `screenshots/`, `dossier.json`).
   `solana.json` and `solana-decisions.md` land beside them.
2. In `token-radar-01`, extend the dashboard dataset with an optional
   `solana` field: the rows of `solana.json` keyed by slug, plus its
   `generated_at` and `stats`. The dashboard is static and offline, so the
   evidence is baked in at build time — the page itself fetches nothing.
3. In the dashboard detail panel, add an "Onchain (Solana)" section for
   rows that carry evidence: program address (shortened, linking to the
   Solana explorer), status badge (`verified` / `unmapped` / `failed`),
   lamports, and last activity time. Board rows can show a small
   verified badge; the existing chain filter already covers Solana.
4. Re-run the main repo's gate and rebuild the three screenshots
   (the board, a detail view, a filtered view) so they show the new
   section. Akun 3 verifies the numbers against `solana-decisions.md`
   before any resubmission.

## What stays unchanged

- The scoring model (`joyboy-radar-1`) and the board order do not change.
  Onchain evidence is display and verification only, until Ketua decides
  otherwise and documents it as a model change.
- No network calls are added to `main.ts` of the entry repo or to the
  dashboard. All RPC reads happen here, at build time, with the as-of
  timestamp recorded in `solana.json`.

## If the main repo resubmits

`solana.json` is regenerated from the same board that is submitted, in
the same run, so the evidence always matches the submitted board. A stale
`solana.json` (different `generated_at` from the board run) must be
regenerated, never submitted as-is.
