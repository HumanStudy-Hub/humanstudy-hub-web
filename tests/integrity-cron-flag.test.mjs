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
