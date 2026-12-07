// Token Launch Radar — Solana onchain evidence module (Akun 1).
//
// Entry point (Node 22, standard library only, no build step).
//
//   node main.ts --board <board.json> [--programs programs.json] [--out out]
//                [--rpc https://api.mainnet-beta.solana.com] [--delay-ms 150]
//
// Reads the radar board (the { rows: [...] } shape token-radar-01 writes),
// finds the rows whose chains include Solana, and verifies each mapped
// protocol's program onchain. Rows with no curated program mapping are
// reported as `unmapped` — never guessed, never faked.
//
// The run writes:
//   solana.json          per-row onchain evidence + network context + stats
//   solana-decisions.md  the decision log: what was mapped, from where,
//                        and anything that failed verification
//
// This module never changes scores. It is an evidence layer: the main repo
// merges solana.json into its dashboard as badges and a detail section, and
// Akun 3 verifies the numbers against this log.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_RPC_URL,
  networkContext,
  sleep,
  verifyProgram,
  type ProgramEntry,
  type ProgramEvidence,
} from './lib/solana.ts';

/** One board row, as token-radar-01's board.json carries it. */
interface BoardRow {
  slug: string;
  name: string;
  chains: string[];
}

/** One row of solana.json. */
interface SolanaRow extends ProgramEvidence {
  chains: string[];
}

function flag(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

function fail(message: string): never {
  process.stderr.write(`token radar solana: ${message}\n`);
  process.exit(1);
}

function readJson<T>(path: string, what: string): T {
  if (!existsSync(path)) fail(`no ${what} at ${path}`);
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    fail(`${what} at ${path} is not valid JSON`);
  }
}

const boardPath = flag('board', 'board.json');
const programsPath = flag('programs', 'programs.json');
const outDir = flag('out', 'out');
const rpcUrl = process.env.SOLANA_RPC_URL ?? flag('rpc', DEFAULT_RPC_URL);
const delayMs = Number(flag('delay-ms', '150'));
if (!Number.isFinite(delayMs) || delayMs < 0) fail('--delay-ms must be a non-negative number');

const board = readJson<{ rows: BoardRow[] }>(boardPath, 'board.json');
if (!Array.isArray(board.rows)) fail('board.json carries no rows array');
const programs = readJson<{ programs: ProgramEntry[] }>(programsPath, 'programs.json');
if (!Array.isArray(programs.programs)) fail('programs.json carries no programs array');
const bySlug = new Map(programs.programs.map((p) => [p.slug, p]));

const solanaRows = board.rows.filter((r) =>
  r.chains.some((c) => c.toLowerCase() === 'solana'),
);

const network = await networkContext(rpcUrl).catch((err: unknown) => {
  fail(`Solana RPC ${rpcUrl} unreachable: ${err instanceof Error ? err.message : String(err)}`);
});

const rows: SolanaRow[] = [];
let verified = 0;
let unmapped = 0;
let failed = 0;
for (const row of solanaRows) {
  const entry = bySlug.get(row.slug);
  if (entry === undefined) {
    unmapped++;
    rows.push({
      slug: row.slug,
      name: row.name,
      chains: row.chains,
      program: '',
      program_source: '',
      status: 'unmapped',
      executable: null,
      owner: null,
      lamports: null,
      last_signature: null,
      last_slot: null,
      last_block_time: null,
      error: 'no program address curated for this slug yet (see programs.json)',
    });
    continue;
  }
  const evidence = await verifyProgram(rpcUrl, entry);
  if (evidence.status === 'verified') verified++;
  else failed++;
  rows.push({ ...evidence, chains: row.chains });
  if (delayMs > 0) await sleep(delayMs);
}

const output = {
  generated_at: new Date().toISOString(),
  rpc_url: rpcUrl,
  network,
  stats: {
    board_rows: board.rows.length,
    solana_rows: solanaRows.length,
    mapped: programs.programs.length,
    verified,
    unmapped,
    failed,
  },
  rows,
};

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'solana.json'), `${JSON.stringify(output, null, 2)}\n`);

const lines: string[] = [
  '# Solana onchain evidence — decision log',
  '',
  `Generated ${output.generated_at} from board ${boardPath} against ${rpcUrl}.`,
  `Network slot ${network.slot}, epoch ${network.epoch}.`,
  '',
  `Board rows: ${board.rows.length}; Solana rows: ${solanaRows.length}; ` +
    `verified ${verified}, unmapped ${unmapped}, failed ${failed}.`,
  '',
  '## Program mapping (programs.json)',
  '',
  'Each mapping names its source. A program address is only trusted after',
  'getAccountInfo confirms it exists and is executable; a wrong address',
  'surfaces below as a failure, never as silent data.',
  '',
  ...programs.programs.map(
    (p) => `- ${p.slug} — \`${p.program}\` — source: ${p.source}${p.note ? ` — ${p.note}` : ''}`,
  ),
  '',
  '## Verification results',
  '',
  ...rows.map((r) => {
    if (r.status === 'verified') {
      const when =
        r.last_block_time === null
          ? 'no recent signature in the checked window'
          : `last activity ${new Date(r.last_block_time * 1000).toISOString()} (slot ${r.last_slot})`;
      return `- ${r.slug}: verified — program \`${r.program}\`, ${r.lamports} lamports, ${when}.`;
    }
    if (r.status === 'unmapped') return `- ${r.slug}: unmapped — ${r.error}`;
    return `- ${r.slug}: ${r.status} — program \`${r.program}\` — ${r.error ?? 'no detail'}.`;
  }),
  '',
  '## Limits',
  '',
  '- Only rows whose chains include Solana are checked; the rest of the board is untouched.',
  '- A verified program proves the program exists and is live onchain. It does not prove',
  '  TVL, usage, or that a token launch will happen — those stay with the snapshot model.',
  '- The public RPC endpoint is rate-limited; re-runs space calls out and retry on failure.',
  '',
];
writeFileSync(join(outDir, 'solana-decisions.md'), `${lines.join('\n')}\n`);

process.stdout.write(
  `token radar solana: ${solanaRows.length} Solana rows from ${board.rows.length} board rows — ` +
    `${verified} verified, ${unmapped} unmapped, ${failed} failed -> ${join(outDir, 'solana.json')}\n`,
);
