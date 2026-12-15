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

// Production sets TRY_SUPABASE_SERVICE_KEY only; community publishing failed with "could not check your publish
// history" because it read SUPABASE_SERVICE_ROLE_KEY alone.
test('community store uses the shared service key rule (TRY_SUPABASE_SERVICE_KEY in production)', async t => {
  const keys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'TRY_SUPABASE_SERVICE_KEY'];
  const old = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  t.after(() => { for (const [k, v] of Object.entries(old)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  process.env.SUPABASE_URL = 'https://db.test'; delete process.env.SUPABASE_SERVICE_ROLE_KEY; process.env.TRY_SUPABASE_SERVICE_KEY = 'service-fixture';
  const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { seen.push({ url: String(url), auth: init?.headers?.Authorization ?? init?.headers?.authorization }); return Response.json([{ id: 'a' }]); };
  t.after(() => { globalThis.fetch = realFetch; });
  const config = load('lib/try-online-config.ts');
  const store = load('lib/community-store.ts', { './try-online-config': config });
  assert.equal(store.storeConfigured(), true);
  assert.equal(await store.countRecentContributions('11111111-1111-4111-8111-111111111111', new Date().toISOString()), 1);
  assert.match(seen[0].url, /^https:\/\/db\.test\/rest\/v1\/contributions\?/);
  assert.equal(seen[0].auth, 'Bearer service-fixture');
});
