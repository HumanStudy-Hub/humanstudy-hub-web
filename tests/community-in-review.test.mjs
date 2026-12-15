import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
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

const REPO = 'HumanStudy-Hub/HumanStudy-Bench';
const id = 'f6b7484a-4579-4fa8-b4b1-69fb7662aec6';
const row = { id, paper_key: 'doi:10.1145/3544548.3581368', status: 'pr_open', pr_number: 112, branch: `community/${id}`, created_at: '2026-12-15T02:15:00Z', owner_id: 'secret-owner', folder: 'f', error: 'x' };
const pull = { number: 112, state: 'open', title: 'Community: Exam Eustress: Designing Brief Online Interventions (2023) — Xuan Liu', user: { login: 'XuanL17' }, head: { ref: `community/${id}` }, html_url: 'https://evil.example/pull/112',
  body: `Reconstruction of x\n\n- Folder: \`community/paper_abc/proposals/${id}\`\n- Paper key: \`${row.paper_key}\`\n- Paper id: \`paper_0123456789abcdef01234567\`\n- Author: @XuanL17` };

function mod(store = {}) {
  return load('lib/community-in-review.ts', { './community-store': { storeConfigured: () => true, communityRest: async () => [row], ...store } });
}

test('joins open PRs to rows and exposes only PR-public fields', () => {
  const { joinInReview } = mod();
  const [item, ...rest] = joinInReview([row], [pull], REPO);
  assert.equal(rest.length, 0);
  assert.deepEqual(Object.keys(item).sort(), ['basePaperId', 'createdAt', 'paperId', 'paperKey', 'prNumber', 'prUrl', 'status', 'submitter', 'title']);
  assert.equal(item.basePaperId, 'paper_0123456789abcdef01234567');
  assert.equal(item.title, 'Exam Eustress: Designing Brief Online Interventions');
  assert.equal(item.submitter, 'XuanL17');
  assert.equal(item.prUrl, `https://github.com/${REPO}/pull/112`, 'URL is built from the repo, not taken from the API');
  assert.equal(item.paperId, 'paper_' + createHash('sha256').update(row.paper_key).digest('hex').slice(0, 24));
  assert.ok(!JSON.stringify(item).includes('secret-owner'));
});

test('drops closed PRs, foreign branches, final statuses and rows without a PR', () => {
  const { joinInReview } = mod();
  assert.equal(joinInReview([row], [{ ...pull, state: 'closed' }], REPO).length, 0);
  assert.equal(joinInReview([row], [{ ...pull, head: { ref: 'community/other' } }], REPO).length, 0);
  assert.equal(joinInReview([{ ...row, status: 'merged' }], [pull], REPO).length, 0);
  assert.equal(joinInReview([{ ...row, pr_number: null }], [pull], REPO).length, 0);
  assert.equal(joinInReview([{ ...row, paper_key: 'doi:10.1/other' }], [pull], REPO).length, 0, 'PR body must name the same paper key');
  assert.equal(joinInReview([row], [{ ...pull, body: pull.body.replace(id + '`', 'other`') }], REPO).length, 0, 'PR body must name the same folder');
  assert.equal(joinInReview([row], [{ ...pull, body: null }], REPO).length, 0);
  assert.equal(joinInReview([{ ...row, branch: 'community/other' }], [{ ...pull, head: { ref: 'community/other' } }], REPO).length, 0);
});

test('title parsing keeps hyphens inside titles', () => {
  const { titleFromPull } = mod();
  assert.equal(titleFromPull('Community: Self-Control - A Study (2025) — A. Name'), 'Self-Control - A Study');
  assert.equal(titleFromPull(undefined), '');
});

test('matches Library papers by id, alias or DOI (case-insensitive)', () => {
  const { joinInReview, matchesPaper } = mod();
  const [item] = joinInReview([row], [pull], REPO);
  assert.ok(matchesPaper({ id: item.paperId }, item));
  assert.ok(matchesPaper({ id: 'paper_x', aliases: ['DOI:10.1145/3544548.3581368'] }, item));
  assert.ok(matchesPaper({ id: 'paper_x', aliases: [], doi: '10.1145/3544548.3581368' }, item));
  assert.ok(matchesPaper({ id: 'paper_x', aliases: ['community:doi:10.1145/3544548.3581368'] }, item));
  assert.ok(matchesPaper({ id: 'paper_0123456789abcdef01234567' }, item), 'the paper it was forked from');
  assert.ok(matchesPaper({ id: 'paper_x', bibliography: { doi: '10.1145/3544548.3581368' } }, item));
  assert.ok(matchesPaper({ id: 'paper_x', paperKey: 'doi:10.1145/3544548.3581368' }, item));
  assert.ok(!matchesPaper({ id: 'paper_x', aliases: ['doi:10.1/other'] }, item));
});

test('listInReview caches a minute, backs off after a failure and drops a list older than five minutes', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json([pull]); };
  const m = mod();
  assert.equal((await m.listInReview(1000)).length, 1);
  assert.equal((await m.listInReview(30_000)).length, 1);
  assert.equal(calls, 1);
  globalThis.fetch = async () => { calls++; throw new Error('down'); };
  assert.equal((await m.listInReview(120_000)).length, 1, 'keeps the last good list briefly when GitHub is down');
  assert.equal((await m.listInReview(150_000)).length, 1);
  assert.equal(calls, 2, 'no retry within the back-off window');
  assert.deepEqual(await m.listInReview(400_000), [], 'an unrefreshable list expires');
  assert.deepEqual(await mod({ storeConfigured: () => false }).listInReview(), []);
  assert.deepEqual(await mod({ communityRest: async () => { throw new Error('db'); } }).listInReview(), []);
});

test('concurrent callers share one refresh', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json([pull]); };
  const m = mod();
  const [a, b] = await Promise.all([m.listInReview(1000), m.listInReview(1000)]);
  assert.equal(a.length + b.length, 2);
  assert.equal(calls, 1);
});
