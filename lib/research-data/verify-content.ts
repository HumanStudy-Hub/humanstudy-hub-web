// Server-only byte verification. No model calls; bounded decompression and no content logging.
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import type { ResearchContentRow, ContentManifest } from './contract';

const PART = 4 * 1024 * 1024, OBJECT = 8 * 1024 * 1024;
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
export type StoredContent = ResearchContentRow & { owner_id: string };
interface Reader {
  row(owner: string, hash: string): Promise<StoredContent | null>;
  object(owner: string, hash: string): Promise<Uint8Array>;
}
function decode(row: StoredContent, stored: Uint8Array): Buffer {
  if (stored.length !== row.stored_bytes || stored.length > OBJECT) throw new Error('stored_size_mismatch');
  const bytes = row.encoding === 'gzip' ? gunzipSync(stored, { maxOutputLength: PART }) : Buffer.from(stored);
  if (bytes.length > PART) throw new Error('content_part_too_large');
  return bytes;
}
export async function verifyContent(row: StoredContent, read: Reader, onBytes?: (bytes: Buffer) => void): Promise<void> {
  if (!/^[a-f0-9]{64}$/.test(row.sha256)) throw new Error('invalid_hash');
  const bytes = decode(row, await read.object(row.owner_id, row.sha256));
  if (row.kind !== 'manifest') {
    if (bytes.length !== row.bytes || sha(bytes) !== row.sha256) throw new Error('content_hash_mismatch');
    onBytes?.(bytes);
    return;
  }
  const manifest = JSON.parse(bytes.toString('utf8')) as ContentManifest;
  if (manifest.format !== 'humanstudy-content-parts-v1' || manifest.sha256 !== row.sha256 || manifest.bytes !== row.bytes ||
      !Array.isArray(manifest.parts) || manifest.parts.length < 2 || manifest.parts.length > 10000 ||
      !Array.isArray(row.parts) || row.parts.length !== manifest.parts.length) throw new Error('invalid_manifest');
  const hash = createHash('sha256'); let count = 0;
  for (const [i, part] of manifest.parts.entries()) {
    if (!/^[a-f0-9]{64}$/.test(part.sha256) || row.parts[i] !== part.sha256 || !Number.isSafeInteger(part.bytes) || part.bytes < 0 || part.bytes > PART) throw new Error('invalid_manifest_part');
    const child = await read.row(row.owner_id, part.sha256);
    if (!child) throw new Error('part_not_uploaded');
    if (child.owner_id !== row.owner_id || child.sha256 !== part.sha256 || child.kind === 'manifest' || child.bytes !== part.bytes) throw new Error('invalid_part_row');
    const data = decode(child, await read.object(row.owner_id, part.sha256));
    if (data.length !== part.bytes || sha(data) !== part.sha256) throw new Error('part_hash_mismatch');
    onBytes?.(data);
    hash.update(data); count += data.length;
  }
  if (count !== row.bytes || hash.digest('hex') !== row.sha256) throw new Error('manifest_hash_mismatch');
}

export async function readStoredObject(response: Response): Promise<Buffer> {
  if (Number(response.headers.get('content-length')) > OBJECT) {
    await response.body?.cancel();
    throw new Error('stored_object_too_large');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('object_missing');
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > OBJECT) {
      await reader.cancel();
      throw new Error('stored_object_too_large');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Failures that say nothing about the stored bytes: the run's time budget, timeouts, network errors, 5xx. */
export function transientFailure(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  if (e.message === 'verification_budget' || e.message === 'service_unreachable' || e.name === 'TimeoutError' || e.name === 'AbortError') return true;
  const status = /^service_(\d{3})$/.exec(e.message);
  // 401/403 are the service key or a Storage policy, not the bytes; 404 (object gone) stays a failure.
  return !!status && (Number(status[1]) >= 500 || ['401', '403', '408', '429'].includes(status[1]));
}

/** Known limit: a manifest whose parts cannot all be read within one run's budget stays unverified (deferred) and
 *  rotates behind other rows; production has one manifest, of 2 parts (2026-12-15). */
export async function verifyPendingContent(config: { url: string; key: string; fetch?: typeof fetch; limit?: number; budgetMs?: number; now?: () => number }) {
  const fetcher = config.fetch ?? fetch, origin = new URL(config.url), now = config.now ?? Date.now;
  if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(origin.hostname))) throw new Error('invalid_service_origin');
  // Reads stop at the budget; status writes get a short slice of a hard limit below the route's maxDuration (60 s).
  const start = now(), deadline = start + Math.max(1_000, config.budgetMs ?? 35_000), hard = deadline + 15_000;
  const request = async (path: string, init: RequestInit = {}, bounded = false) => {
    const left = (bounded ? deadline : hard) - now();
    if (left <= 0) throw new Error('verification_budget');
    let response: Response;
    try {
      response = await fetcher(origin.origin + path, { ...init, cache: 'no-store', signal: AbortSignal.timeout(Math.min(bounded ? 15_000 : 5_000, left)),
        headers: { apikey: config.key, Authorization: `Bearer ${config.key}`, ...init.headers } });
    } catch (e) {
      if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw e;
      throw new Error('service_unreachable'); // fetch rejects only for network failures
    }
    if (!response.ok) throw new Error(`service_${response.status}`);
    return response;
  };
  const mark = (row: StoredContent, body: Record<string, unknown>) =>
    request(`/rest/v1/research_content?owner_id=eq.${row.owner_id}&sha256=eq.${row.sha256}&verified_at=is.null`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  // Failed/missing objects rotate behind never-attempted ones rather than starving the queue.
  const list = await request(`/rest/v1/research_content?verified_at=is.null&select=*&order=verification_attempted_at.asc.nullsfirst,created_at.asc&limit=${Math.max(1, Math.min(50, config.limit ?? 5))}`);
  const rows = await list.json() as StoredContent[], outcome = { checked: 0, verified: 0, pending: 0, failed: 0, deferred: 0 };
  // A body that breaks off mid-transfer says nothing about the stored bytes either.
  const body = async <T>(work: () => Promise<T>): Promise<T> => {
    try { return await work(); }
    catch (e) {
      if (e instanceof Error && (e.message === 'stored_object_too_large' || e.message === 'object_missing')) throw e;
      if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw e;
      throw new Error('service_unreachable');
    }
  };
  const read: Reader = {
    row: async (owner, hash) => {
      const response = await request(`/rest/v1/research_content?owner_id=eq.${owner}&sha256=eq.${hash}&select=*&limit=1`, {}, true);
      return (await body(() => response.json() as Promise<StoredContent[]>))[0] ?? null;
    },
    object: async (owner, hash) => {
      const response = await request(`/storage/v1/object/authenticated/research-content/${owner}/${hash}`, {}, true);
      return body(() => readStoredObject(response));
    },
  };
  for (const row of rows) {
    if (deadline - now() <= 2_000) break; // leave room for this row's two status writes
    outcome.checked++;
    // Stamped before reading, so a run killed mid-object rotates this row behind the others next time.
    await mark(row, { verification_attempted_at: new Date(now()).toISOString() });
    let error: unknown = null;
    try { await verifyContent(row, read); } catch (e) { error = e ?? new Error('unknown'); }
    // Status writes stay outside the byte check: a failed write is a run error, never an integrity verdict.
    if (error === null) {
      await mark(row, { verified_at: new Date(now()).toISOString(), verification_attempted_at: new Date(now()).toISOString(), verification_error: null });
      outcome.verified++;
      continue;
    }
    const pending = error instanceof Error && error.message === 'part_not_uploaded', transient = !pending && transientFailure(error);
    if (pending) outcome.pending++; else if (transient) outcome.deferred++; else outcome.failed++;
    await mark(row, { verification_attempted_at: new Date(now()).toISOString(), verification_error: pending ? 'parts_pending' : transient ? 'verification_unavailable' : 'integrity_check_failed' });
  }
  return outcome;
}
