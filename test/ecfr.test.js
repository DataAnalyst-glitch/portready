import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AT_ONCE, DAY, FAILURE_WAIT, cachedCheck, compareRules } from '../src/server/ecfrCheck.js';

const file = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const quick = { totalMs: 2000, attemptMs: 100, waitMs: 1 };
const good = (url) => {
  if (url.endsWith('titles.json')) return { status: 200, body: JSON.stringify({ titles: [19, 46].map((number) => ({ number, up_to_date_as_of: '2026-12-18' })) }) };
  const section = /section=([\d.]+)/.exec(url)?.[1];
  return { status: 200, body: file(section ? `${section}.xml` : 'part541.xml') };
};
/** A fake eCFR. plan(url, nthTry) may return a response, throw, or return undefined for the real answer. */
function fake(plan = () => undefined) {
  const seen = { calls: {}, open: 0, most: 0 };
  seen.fetch = async (url) => {
    seen.calls[url] = (seen.calls[url] || 0) + 1;
    seen.open += 1;
    seen.most = Math.max(seen.most, seen.open);
    try {
      await new Promise((r) => setTimeout(r, 2));
      return (await plan(url, seen.calls[url])) || good(url);
    } finally { seen.open -= 1; }
  };
  return seen;
}
const one = (url) => url.includes('section=149.3');
const triesOf = (seen) => Object.entries(seen.calls).find(([url]) => one(url))[1];

test('all sections compared gives a match, never more than 3 at once', async () => {
  const ecfr = fake();
  assert.equal((await compareRules(ecfr.fetch, quick)).state, 'match');
  assert.equal(Object.keys(ecfr.calls).length, 10);
  assert.equal(ecfr.most, AT_ONCE);
});
for (const [name, first] of [['503', () => ({ status: 503, body: '' })], ['429', () => ({ status: 429, body: '' })], ['network error', () => { throw new Error('socket closed'); }], ['timeout', () => new Promise((r) => setTimeout(r, 300))]]) {
  test(`one failed request (${name}) then success gives a match`, async () => {
    const ecfr = fake((url, n) => (one(url) && n === 1 ? first() : undefined));
    assert.equal((await compareRules(ecfr.fetch, quick)).state, 'match');
    assert.equal(triesOf(ecfr), 2);
  });
}
test('two failures give unreachable and a five minute wait', async () => {
  const ecfr = fake((url) => (one(url) ? { status: 500, body: '' } : undefined));
  let stored = null;
  let runs = 0;
  const check = (now) => cachedCheck({ read: async () => stored, write: async (v) => { stored = v; }, run: () => { runs += 1; return compareRules(ecfr.fetch, quick); }, now });
  assert.equal((await check(1000000)).state, 'unreachable');
  assert.equal(triesOf(ecfr), 2);
  await check(1000000 + FAILURE_WAIT - 1);
  assert.equal(runs, 1);
  await check(1000000 + FAILURE_WAIT);
  assert.equal(runs, 2);
});
test('a success is kept for a day', async () => {
  let stored = null;
  let runs = 0;
  const check = (now) => cachedCheck({ read: async () => stored, write: async (v) => { stored = v; }, run: () => { runs += 1; return compareRules(fake().fetch, quick); }, now });
  await check(1000000);
  await check(1000000 + DAY - 1);
  assert.equal(runs, 1);
});
for (const [name, answer] of [['401', { status: 401, body: '' }], ['403', { status: 403, body: '' }], ['a bot-check page', { status: 200, body: '<!DOCTYPE html><title>Request Access</title>' }]]) {
  test(`${name} is not retried`, async () => {
    const ecfr = fake((url) => (one(url) ? answer : undefined));
    assert.equal((await compareRules(ecfr.fetch, quick)).state, 'unreachable');
    assert.equal(triesOf(ecfr), 1);
  });
}
test('a slow eCFR ends inside the time budget as a failure', async () => {
  const started = Date.now();
  const ecfr = fake(() => new Promise((r) => setTimeout(r, 500)));
  assert.equal((await compareRules(ecfr.fetch, { totalMs: 150, attemptMs: 100, waitMs: 1 })).state, 'unreachable');
  assert.ok(Date.now() - started < 400);
});
