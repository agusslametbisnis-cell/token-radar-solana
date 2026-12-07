// Token Launch Radar — Solana onchain evidence (Akun 1).
//
// Small JSON-RPC client for Solana's public mainnet endpoint, plus the
// per-protocol verification this module performs. Standard library only,
// no install and no build step. Node 22.18+ (a newer major counts).

export const DEFAULT_RPC_URL = 'https://api.mainnet-beta.solana.com';

/** One entry of programs.json: a board slug and its Solana program. */
export interface ProgramEntry {
  slug: string;
  name: string;
  program: string;
  source: string;
  note?: string;
}

/** What the chain says about one program address. */
export interface ProgramEvidence {
  slug: string;
  name: string;
  program: string;
  program_source: string;
  status: 'verified' | 'not_found' | 'not_executable' | 'rpc_error' | 'unmapped';
  executable: boolean | null;
  owner: string | null;
  lamports: number | null;
  last_signature: string | null;
  last_slot: number | null;
  last_block_time: number | null;
  error: string | null;
}

/** Network context, read once per run so every row shares one as-of point. */
export interface NetworkContext {
  slot: number;
  epoch: number;
  slot_height: number;
  total_supply_lamports: number;
  circulating_supply_lamports: number;
  checked_at: string;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** One JSON-RPC call with retries. Throws when the endpoint stays unreachable. */
export async function rpcCall(
  rpcUrl: string,
  method: string,
  params: unknown[] = [],
  attempts = 3,
): Promise<unknown> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: attempt, method, params }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status} for ${method}`);
      const body = (await res.json()) as { error?: { message: string }; result?: unknown };
      if (body.error) throw new Error(`Solana RPC error for ${method}: ${body.error.message}`);
      return body.result;
    } catch (err) {
      lastError = err;
      if (attempt < attempts) await sleep(400 * attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

interface AccountInfoResult {
  value: {
    executable: boolean;
    lamports: number;
    owner: string;
  } | null;
}

interface SignatureInfo {
  signature: string;
  slot: number;
  blockTime: number | null;
}

/** Verify one program address onchain: it must exist and be executable. */
export async function verifyProgram(
  rpcUrl: string,
  entry: ProgramEntry,
  signatureLimit = 5,
): Promise<ProgramEvidence> {
  const base: ProgramEvidence = {
    slug: entry.slug,
    name: entry.name,
    program: entry.program,
    program_source: entry.source,
    status: 'rpc_error',
    executable: null,
    owner: null,
    lamports: null,
    last_signature: null,
    last_slot: null,
    last_block_time: null,
    error: null,
  };
  try {
    const info = (await rpcCall(rpcUrl, 'getAccountInfo', [
      entry.program,
      { encoding: 'jsonParsed' },
    ])) as AccountInfoResult;
    if (info.value === null) {
      return { ...base, status: 'not_found', error: 'no account at this address' };
    }
    base.executable = info.value.executable;
    base.owner = info.value.owner;
    base.lamports = info.value.lamports;
    if (!info.value.executable) {
      return { ...base, status: 'not_executable', error: 'account exists but is not a program' };
    }
    const sigs = (await rpcCall(rpcUrl, 'getSignaturesForAddress', [
      entry.program,
      { limit: signatureLimit },
    ])) as SignatureInfo[];
    if (sigs.length > 0) {
      base.last_signature = sigs[0]!.signature;
      base.last_slot = sigs[0]!.slot;
      base.last_block_time = sigs[0]!.blockTime;
    }
    return { ...base, status: 'verified' };
  } catch (err) {
    return { ...base, error: err instanceof Error ? err.message : String(err) };
  }
}

/** One shared network snapshot for the run. */
export async function networkContext(rpcUrl: string): Promise<NetworkContext> {
  const slot = (await rpcCall(rpcUrl, 'getSlot')) as number;
  const epochInfo = (await rpcCall(rpcUrl, 'getEpochInfo')) as {
    epoch: number;
    slotIndex: number;
  };
  const supply = (await rpcCall(rpcUrl, 'getSupply')) as {
    value: { total: number; circulating: number };
  };
  return {
    slot,
    epoch: epochInfo.epoch,
    slot_height: epochInfo.slotIndex,
    total_supply_lamports: supply.value.total,
    circulating_supply_lamports: supply.value.circulating,
    checked_at: new Date().toISOString(),
  };
}
