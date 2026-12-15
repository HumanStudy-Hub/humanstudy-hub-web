import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the integrity cron verifies stored content even while web collection is off', () => {
  const src = readFileSync(new URL('../app/api/cron/research-integrity/route.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /RESEARCH_COLLECTION_V1_ENABLED/);
  assert.match(src, /CRON_SECRET/);
  assert.match(src, /timingSafeEqual/);
  const outbox = readFileSync(new URL('../app/api/cron/research-outbox/route.ts', import.meta.url), 'utf8');
  assert.match(outbox, /RESEARCH_COLLECTION_V1_ENABLED/, 'the outbox stays behind the flag');
});

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
function load(rel) {
  const src = readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const m = { exports: {} }; new Function('require', 'module', 'exports', js)(require, m, m.exports); return m.exports;
}
const { verifyPendingContent } = load('lib/research-data/verify-content.ts');
const owner = '11111111-1111-4111-8111-111111111111';
const rowFor = (b) => ({ owner_id: owner, sha256: createHash('sha256').update(b).digest('hex'), kind: 'whole', bytes: b.length, stored_bytes: b.length, encoding: 'identity' });

test('a Storage outage is deferred, never recorded as an integrity failure', async () => {
  const b = Buffer.from('x'), updates = [];
  const r = await verifyPendingContent({ url: 'https://db.test', key: 'k', fetch: async (url, init = {}) => {
    if (init.method === 'PATCH') { updates.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); }
    if (url.includes('/storage/')) return new Response('down', { status: 503 });
    return Response.json([rowFor(b)]);
  } });
  assert.deepEqual(r, { checked: 1, verified: 0, pending: 0, failed: 0, deferred: 1 });
  assert.equal(updates.at(-1).verification_error, 'verification_unavailable');
});

test('a corrupt object is still a failure', async () => {
  const b = Buffer.from('abc'), updates = [];
  const r = await verifyPendingContent({ url: 'https://db.test', key: 'k', fetch: async (url, init = {}) => {
    if (init.method === 'PATCH') { updates.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); }
    if (url.includes('/storage/')) return new Response(Buffer.from('abd'));
    return Response.json([rowFor(b)]);
  } });
  assert.equal(r.failed, 1); assert.equal(updates.at(-1).verification_error, 'integrity_check_failed');
});

test('the run stops starting rows once its time budget is spent', async () => {
  let t = 0; const rows = [rowFor(Buffer.from('a')), rowFor(Buffer.from('b')), rowFor(Buffer.from('c'))];
  const r = await verifyPendingContent({ url: 'https://db.test', key: 'k', limit: 20, budgetMs: 5000, now: () => t, fetch: async (url, init = {}) => {
    if (init.method === 'PATCH') return new Response(null, { status: 204 });
    if (url.includes('/storage/')) { t += 2000; const h = url.split('/').pop(); return new Response(Buffer.from(['a', 'b', 'c'].find(x => createHash('sha256').update(x).digest('hex') === h))); }
    return Response.json(rows);
  } });
  assert.equal(r.verified, 2); assert.equal(r.checked, 2);
});

test('a corrupt manifest body is a failure, a network error is deferred', async () => {
  const body = Buffer.from('null'), row = { ...rowFor(body), kind: 'manifest', parts: [] }, updates = [];
  await verifyPendingContent({ url: 'https://db.test', key: 'k', fetch: async (url, init = {}) => {
    if (init.method === 'PATCH') { updates.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); }
    if (url.includes('/storage/')) return new Response(body);
    return Response.json([row]);
  } });
  assert.equal(updates.at(-1).verification_error, 'integrity_check_failed');
  const r = await verifyPendingContent({ url: 'https://db.test', key: 'k', fetch: async (url, init = {}) => {
    if (init.method === 'PATCH') return new Response(null, { status: 204 });
    if (url.includes('/storage/')) throw new TypeError('fetch failed');
    return Response.json([rowFor(Buffer.from('y'))]);
  } });
  assert.equal(r.deferred, 1);
});

test('status writes stay inside the hard limit even when a row starts at the end of the budget', async () => {
  let t = 0; const writes = [];
  await verifyPendingContent({ url: 'https://db.test', key: 'k', budgetMs: 10_000, now: () => t, fetch: async (url, init = {}) => {
    if (init.method === 'PATCH') { writes.push(t); t += 4_000; return new Response(null, { status: 204 }); }
    if (url.includes('/storage/')) { t += 7_500; return new Response('z'); }
    return Response.json([rowFor(Buffer.from('q')), rowFor(Buffer.from('r'))]);
  } });
  assert.ok(t <= 25_000, `finished at ${t} ms`);
});

test('a body that breaks off is deferred; a rejected success write is never an integrity failure', async () => {
  const b = Buffer.from('ok'), updates = [];
  const broken = new ReadableStream({ start(c) { c.error(new Error('socket closed')); } });
  const r = await verifyPendingContent({ url: 'https://db.test', key: 'k', fetch: async (url, init = {}) => {
    if (init.method === 'PATCH') { updates.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); }
    if (url.includes('/storage/')) return new Response(broken);
    return Response.json([rowFor(b)]);
  } });
  assert.equal(r.deferred, 1); assert.equal(updates.at(-1).verification_error, 'verification_unavailable');
  const seen = [];
  await assert.rejects(verifyPendingContent({ url: 'https://db.test', key: 'k', fetch: async (url, init = {}) => {
    if (init.method === 'PATCH') { const u = JSON.parse(init.body); seen.push(u); return new Response(null, { status: u.verified_at ? 403 : 204 }); }
    if (url.includes('/storage/')) return new Response(b);
    return Response.json([rowFor(b)]);
  } }), /service_403/);
  assert.ok(!seen.some(u => u.verification_error === 'integrity_check_failed'));
});

test('a denied Storage read is deferred, a missing object is a failure', async () => {
  for (const [status, expected] of [[403, 'verification_unavailable'], [404, 'integrity_check_failed']]) {
    const updates = [];
    await verifyPendingContent({ url: 'https://db.test', key: 'k', fetch: async (url, init = {}) => {
      if (init.method === 'PATCH') { updates.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); }
      if (url.includes('/storage/')) return new Response('', { status });
      return Response.json([rowFor(Buffer.from('s'))]);
    } });
    assert.equal(updates.at(-1).verification_error, expected);
  }
});
