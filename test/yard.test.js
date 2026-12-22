import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../src/engine/core.js';
import { sampleShipments } from '../src/engine/samples.js';
import { withInvoiceFlag } from '../src/engine/changes.js';
import { deskNumbers, doFirst, freeClock, nextThing, urgency } from '../src/engine/view.js';

const D = '2026-12-22';
const samples = () => sampleShipments(D).map((r, i) => withInvoiceFlag({ ...r, key: `ID-${i + 1}` }));

test('the number cards match the figures on the desk', () => {
  const n = deskNumbers(samples(), D);
  assert.deepEqual([n.containers, n.running, n.onHold, n.overdue, n.difference], [6, '$1,450', 1, 1, '$500']);
});
test('do this first names the container and what waiting adds', () => {
  assert.equal(doFirst(samples(), D, 1).sentence, 'Send a truck to SMPU 000005-0. Waiting until tomorrow adds $250.');
  assert.equal(doFirst(samples(), D, 0), null);
});
test('the free-day clock counts used, left and paid days', () => {
  const s = samples();
  assert.equal(freeClock(s[4], D).text, '5 free, 4 paid');
  assert.deepEqual(freeClock(s[4], D).blocks, [...Array(5).fill('used'), ...Array(4).fill('paid')]);
  assert.equal(freeClock(s[0], D), null);
  const fresh = { ...s[4], freeStart: addDays(D, -1), availableDate: addDays(D, -1) };
  assert.equal(freeClock(fresh, D).text, '2 of 5 free days used');
  assert.equal(freeClock(fresh, D).blocks.filter((b) => b === 'left').length, 3);
});
test('the clock shows at most 14 blocks', () => {
  const late = { ...samples()[4], freeStart: addDays(D, -30) };
  const clock = freeClock(late, D);
  assert.equal(clock.blocks.length, 14);
  assert.equal(clock.more, 17);
});
test('colour names follow the state of each sample', () => {
  assert.deepEqual(samples().map((r) => urgency(r, D)), ['blue', 'red', 'orange', 'amber', 'red', 'amber']);
});
test('every sample has one plain next step', () => {
  for (const r of samples()) assert.match(nextThing(r, D), /^[A-Z][^0-9]*\.$/);
});
