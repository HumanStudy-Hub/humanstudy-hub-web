import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
function load(file, dependencies = {}) {
  const source = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', js)(name => dependencies[name] ?? require(name), loaded, loaded.exports);
  return loaded.exports;
}

// The store sits in another team than the project, so Vercel OIDC is refused: every server-side Blob call must
// carry the read-write token explicitly (else @vercel/blob 2.x prefers OIDC when BLOB_STORE_ID is set).
test('server-side Blob calls pass the read-write token, never relying on OIDC', async t => {
  const old = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_store_fixture';
  t.after(() => { if (old === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = old; });
  const calls = [];
  const blob = {
    head: async (p, o) => { calls.push(['head', o]); return { pathname: p }; },
    issueSignedToken: async (o) => { calls.push(['issueSignedToken', o]); return { delegationToken: 'd', clientSigningToken: 'c' }; },
    presignUrl: async () => ({ presignedUrl: 'https://store.private.blob.vercel-storage.com/x' }),
    list: async (o) => { calls.push(['list', o]); return { blobs: [{ pathname: 'old', uploadedAt: new Date(0) }], hasMore: false }; },
    del: async (p, o) => { calls.push(['del', o]); },
  };
  const paper = load('lib/blob-paper.ts', { '@vercel/blob': blob });
  assert.ok(await paper.blobUpload('community/u/x.zip'));
  await paper.signedBlobUrl('community/u/x.zip');
  process.env.CRON_SECRET = process.env.CRON_SECRET || 'cron-fixture';
  const cleanup = load('app/api/blob/cleanup/route.ts', { '@vercel/blob': blob, '@/lib/blob-paper': paper,
    'next/server': { NextResponse: { json: (v, i) => Response.json(v, i) } } });
  const res = await cleanup.GET(new Request('https://hub.test/api/blob/cleanup', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
  assert.ok(res.status < 500, `cleanup ran (${res.status})`);
  for (const [name, options] of calls) assert.equal(options?.token, 'vercel_blob_rw_store_fixture', `${name} carries the read-write token`);
  assert.deepEqual(calls.map(([n]) => n), ['head', 'issueSignedToken', 'list', 'del']);
});
