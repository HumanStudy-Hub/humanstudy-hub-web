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
const budget = load('lib/anthropic-messages-budget.ts');
const settlement = load('lib/provider-usage-settlement.ts');
const model = 'anthropic/claude-haiku-5.5', user = '11111111-1111-4111-8111-111111111111';
const enc = new TextEncoder();

// Shapes recorded from OpenRouter /api/v1/messages on 2026-12-14 (ids shortened).
const sse = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const finalUsage = { input_tokens: 12, output_tokens: 14, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, cost: 0.0000082, is_byok: false };
const stream = (usage = finalUsage, stop = 'end_turn') =>
  sse('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', content: [], model, usage: { input_tokens: 12, output_tokens: 4 } } })
  + sse('ping', {})
  + sse('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
  + sse('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Hi' } })
  + sse('content_block_stop', { index: 0 })
  + sse('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage })
  + sse('message_stop', {});

function wrap(text, { streaming = true, status = 200 } = {}) {
  const upstream = new Response(new ReadableStream({ start(c) { c.enqueue(enc.encode(text)); c.close(); } }),
    { status, headers: { 'content-type': streaming ? 'text/event-stream' : 'application/json', 'x-generation-id': 'gen-other' } });
  const calls = [], reports = [];
  const body = settlement.withProviderUsageSettlement(upstream, { streaming, format: 'anthropic', signal: new AbortController().signal,
    settle: async amount => { calls.push(amount); return true; }, report: o => reports.push(o) });
  return { body, calls, reports };
}

test('a native stream passes through unchanged and settles from usage.cost', async () => {
  for (const stop of ['end_turn', 'tool_use', 'max_tokens', 'model_context_window_exceeded']) {
    const text = stream(finalUsage, stop), h = wrap(text);
    assert.equal(await new Response(h.body).text(), text);
    assert.deepEqual(h.calls, [9]);
    assert.equal(h.reports[0].state, 'settled');
    assert.equal(h.reports[0].generationId, 'msg_1');
  }
});

test('a non-streamed native reply settles from its usage.cost', async () => {
  const text = JSON.stringify({ id: 'msg_2', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'x' }], stop_reason: 'end_turn', usage: { ...finalUsage, cost: 0.0061073 } });
  const h = wrap(text, { streaming: false });
  assert.equal(await new Response(h.body).text(), text);
  assert.deepEqual(h.calls, [6108]);
});

test('missing or doubtful native accounting never refunds the reservation', async () => {
  const noCost = { ...finalUsage }; delete noCost.cost;
  const variants = [
    stream(noCost),
    stream().replace(sse('message_stop', {}), ''),
    stream() + sse('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'late' } }),
    stream().replace('"stop_reason":"end_turn"', '"stop_reason":"made_up"'),
    sse('error', { error: { type: 'overloaded_error', message: 'busy' } }),
    stream({ ...finalUsage, cost: -1 }),
  ];
  for (const text of variants) {
    const h = wrap(text);
    await new Response(h.body).text();
    assert.deepEqual(h.calls, [], text.slice(0, 80));
    assert.equal(h.reports[0].state, 'retained');
  }
});

test('the reservation prices every input token at the worst rate and output at its long-context rate', () => {
  const body = { model, max_tokens: 1000, messages: [{ role: 'user', content: 'a'.repeat(100_000) }] };
  const b = budget.boundedMessages(body, user);
  assert.ok(!('refused' in b));
  // Text by its bytes (plus keys and the format overhead): at least 100,000 + 4,096 input tokens at 1.2, 1,000 output at 3.0.
  assert.ok(b.reservationMicrousd >= Math.ceil((100_000 + 4096) * 1.2 + 1000 * 3.0));
  assert.ok(b.reservationMicrousd < Math.ceil((100_200 + 4096) * 1.2 + 1000 * 3.0));
  // Worst real cost of those tokens: all past 100k (5x) and written to a 1-hour cache (2x): 1.00 USD per million in, 2.50 out.
  assert.ok(b.reservationMicrousd > 100_000 * 1.0 + 1000 * 2.5);
  const sent = JSON.parse(b.wire);
  assert.deepEqual(sent.messages, body.messages);
  assert.equal(sent.metadata.user_id, 'hsd:' + user);
});

test('pictures and PDFs are reserved at their worst-case billing; unsizable sources are refused', () => {
  const doc = (source, extra = {}) => ({ model, max_tokens: 10, messages: [{ role: 'user', content: [{ type: 'document', source, ...extra }, { type: 'text', text: 'x' }] }] });
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n').toString('base64');
  const withPdf = budget.boundedMessages(doc({ type: 'base64', media_type: 'application/pdf', data: pdf }), user);
  assert.ok(withPdf.reservationMicrousd >= 1_000_000 * 1.2, 'any PDF reserves the whole input window');
  const nestedPdf = budget.boundedMessages({ model, max_tokens: 10, messages: [{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf } }] }] }] }, user);
  assert.ok(nestedPdf.reservationMicrousd >= 1_000_000 * 1.2, 'also inside a tool result');
  const image = budget.boundedMessages({ model, max_tokens: 10, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } }] }] }, user);
  assert.ok(image.reservationMicrousd >= 5000 * 1.2);
  for (const source of [{ type: 'url', url: 'https://example.test/a.pdf' }, { type: 'file', file_id: 'file_1' }, { type: 'base64', media_type: 'application/zip', data: 'AAAA' }, { type: 'base64', media_type: 'application/pdf', data: 'not base64!' }])
    assert.ok('refused' in budget.boundedMessages(doc(source), user), JSON.stringify(source));
});

test('every byte outside inline media counts: document context, titles, tool arguments and schemas', () => {
  const small = budget.boundedMessages({ model, max_tokens: 10, messages: [{ role: 'user', content: [{ type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'x' }, context: '' }] }] }, user);
  const big = budget.boundedMessages({ model, max_tokens: 10, messages: [{ role: 'user', content: [{ type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'x' }, context: 'c'.repeat(240_000), title: 't'.repeat(1000) }] }] }, user);
  assert.ok(big.reservationMicrousd - small.reservationMicrousd >= 241_000 * 1.2, 'document context and title are reserved');
  // An image-shaped object inside tool arguments is plain text, never a 5,000-token picture.
  const data = 'A'.repeat(400_000);
  const shaped = budget.boundedMessages({ model, max_tokens: 10, messages: [
    { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'save', input: { type: 'image', source: { type: 'base64', media_type: 'image/png', data } } }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] }] }, user);
  assert.ok(shaped.reservationMicrousd >= 400_000 * 1.2);
  const schema = budget.boundedMessages({ model, max_tokens: 10, tools: [{ name: 'x', input_schema: { type: 'object', description: 'd'.repeat(300_000) } }], messages: [{ role: 'user', content: 'hi' }] }, user);
  assert.ok(schema.reservationMicrousd >= 300_000 * 1.2);
});

test('client tools as @ai-sdk/anthropic writes them are accepted (eager_input_streaming and friends)', () => {
  const tool = { name: 'read', description: 'Read a file', input_schema: { type: 'object' }, cache_control: { type: 'ephemeral' },
    eager_input_streaming: true, strict: true, defer_loading: false, input_examples: [{ filePath: 'a' }] };
  const b = budget.boundedMessages({ model, max_tokens: 10, tools: [tool], messages: [{ role: 'user', content: 'hi' }] }, user);
  assert.ok(!('refused' in b), JSON.stringify(b));
  assert.deepEqual(JSON.parse(b.wire).tools, [tool]);
});

test('requests outside the native contract are refused', () => {
  const base = { model, max_tokens: 10, messages: [{ role: 'user', content: 'hi' }] };
  for (const body of [{ ...base, model: 'deepseek/deepseek-v4.1-flash' }, { ...base, max_tokens: 40_000 }, { ...base, max_tokens: 0 }, { ...base, messages: [] },
    { ...base, provider: { order: ['x'] } }, { ...base, stream: 'yes' }, { ...base, thinking: { type: 'enabled', budget_tokens: 20 } },
    { ...base, '': 1, provider: {} }, { ...base, tools: [{ type: 'web_search_20250305', name: 'web_search' }] },
    { ...base, messages: [{ role: 'user', content: [{ type: 'server_tool_use', id: 's', name: 'web_search', input: {} }] }] },
    { ...base, messages: [{ role: 'user', content: [{ type: 'text', text: 'x', nested: JSON.parse('['.repeat(100) + ']'.repeat(100)) }] }] },
    { ...base, system: [{ type: 'image', source: {} }] },
    { ...base, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: { toString: null }, data: 'AAAA' } }] }] },
    { ...base, messages: [{ role: 'user', content: [{ type: 'text', text: 'x', wide: new Array(300_000).fill(0) }] }] }])
    assert.ok('refused' in budget.boundedMessages(body, user), JSON.stringify(body).slice(0, 80));
});

test('the native route forwards only after a reservation and never without an allowance', async t => {
  const env = { OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY, VERCEL_ENV: process.env.VERCEL_ENV, HOSTED_MODEL_QUOTAS: process.env.HOSTED_MODEL_QUOTAS };
  process.env.OPENROUTER_API_KEY = 'fixture-provider'; process.env.VERCEL_ENV = 'production'; delete process.env.HOSTED_MODEL_QUOTAS;
  t.after(() => { for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  let quota = 'production', reserved = 'res-1', forwards = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { forwards.push({ url, init }); return new Response(stream(), { status: 200, headers: { 'content-type': 'text/event-stream' } }); };
  t.after(() => { globalThis.fetch = realFetch; });
  const settled = [];
  const route = load('app/api/desktop/v1/messages/route.ts', {
    '@/lib/provider-usage-settlement': settlement,
    '@/lib/hosted-model-quota': { hostedQuotaEnvironment: () => quota, reserveHostedCompletion: async () => reserved, settleHostedCompletion: async (id, amount) => { settled.push([id, amount]); return true; } },
    '@/lib/bounded-request': load('lib/bounded-request.ts'),
    'next/server': { NextResponse: { json: (value, init) => Response.json(value, init) } },
    '@/lib/desktop-access': { bearer: r => (r.headers.get('authorization') || '').replace(/^Bearer /, '') || null, verifyDesktopKey: k => k === 'good' ? user : null, DESKTOP_MODELS: [model] },
    '@/lib/try-dev-models': { isDevPreview: () => false, devModelAccess: () => false },
    '@/lib/try-dev-model-budget': { reserveDevCompletion: async () => false },
    '@/lib/anthropic-messages-budget': budget,
  });
  const call = (headers, body = { model, max_tokens: 50, stream: true, messages: [{ role: 'user', content: 'hi' }] }) =>
    route.POST(new Request('https://hub.test/api/desktop/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
  assert.equal((await call({ 'x-api-key': 'bad' })).status, 401);
  const ok = await call({ 'x-api-key': 'good' });
  assert.equal(ok.status, 200);
  await ok.text();
  assert.equal(forwards.length, 1);
  assert.equal(forwards[0].url, 'https://openrouter.ai/api/v1/messages');
  assert.equal(JSON.parse(forwards[0].init.body).metadata.user_id, 'hsd:' + user);
  assert.deepEqual(settled, [['res-1', 9]]);
  reserved = null;
  assert.equal((await call({ authorization: 'Bearer good' })).status, 429);
  quota = null;
  assert.equal((await call({ 'x-api-key': 'good' })).status, 503, 'no allowance configured: never forwarded unreserved');
  assert.equal(forwards.length, 1);
});
