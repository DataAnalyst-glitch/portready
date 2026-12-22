import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addDays, findMoney, money, parseDate } from '../src/engine/core.js';
import { costAt, documentStatus, freeTime, lfdOf, summarise, truckPlan } from '../src/engine/shipment.js';
import { ITEMS, MAX_TEXT, checkInvoice, draftRequest, fits, parseInvoice } from '../src/engine/invoice.js';
import { SAMPLE_TIERS, sampleInvoice, sampleShipments } from '../src/engine/samples.js';
import { applyChange, buildRecord, fromNotice, withInvoiceFlag } from '../src/engine/changes.js';
import { extractSections, matches, ruleStatus } from '../src/engine/rules.js';
import { confirmFirst, tokenFor } from '../src/server/confirm.js';
import { DOCUMENTS, stages } from '../src/engine/shipment.js';
import { runSampleLoad, samplesUnfinished } from '../src/engine/loader.js';
import { loadSampleStep } from '../src/server/sampleLoad.js';
import { deskView, statusSentence } from '../src/engine/view.js';
import { todayRows } from '../src/engine/agentView.js';

const D = '2026-12-22';
const d = (n) => addDays(D, n);
const file = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const samples = () => sampleShipments(D).map((r, i) => ({ ...r, key: `PR-${i + 1}` }));
const s3 = () => samples()[2];
const item = (result, id) => result.items.find((i) => i.item === id);
const invoice = sampleInvoice(D);
const complete = file('../samples/invoice-complete-other-layout.txt');
const ft = (pickup, extra = {}) => freeTime({ freeStart: '2027-01-01', freeDays: 5, tiers: SAMPLE_TIERS, pickup, ...extra });

// ---- free time ----
test('day 1 is the free-time start date', () => assert.equal(ft('2027-01-05').lfd, '2027-01-05'));
test('pickup on the LFD costs nothing', () => assert.equal(ft('2027-01-05').total, 0));
test('the day after the LFD is chargeable day 1', () => assert.equal(ft('2027-01-06').total, 15000));
test('tier boundary: day 4 is still the first tier', () => assert.equal(ft('2027-01-09').total, 60000));
test('tier boundary: day 5 moves to the second tier', () => {
  const r = ft('2027-01-10');
  assert.equal(r.total, 85000);
  assert.equal(r.sentence, '5 chargeable days after 5 free days: 4 at $150, 1 at $250.');
});
test('zero free days charges from the start date', () => {
  const r = ft('2027-01-01', { freeDays: 0 });
  assert.equal(r.lfd, '2026-12-31');
  assert.equal(r.total, 15000);
});
test('pickup inside free time', () => assert.equal(ft('2027-01-03').total, 0));
test('pickup before free time starts', () => {
  const r = ft('2026-12-30', { freeDays: 0 });
  assert.equal(r.total, 0);
  assert.match(r.sentence, /before free time/);
});
test('month end', () => assert.equal(ft('2027-03-05', { freeStart: '2027-02-27', freeDays: 2 }).lfd, '2027-02-28'));
test('leap year month end', () => assert.equal(ft('2028-03-05', { freeStart: '2028-02-28', freeDays: 2 }).lfd, '2028-02-29'));
test('year end', () => {
  const r = ft('2027-01-02', { freeStart: '2026-12-30', freeDays: 3 });
  assert.equal(r.lfd, '2027-01-01');
  assert.equal(r.total, 15000);
});
test('working-day tariffs cannot be checked', () => assert.equal(ft('2027-01-10', { dayType: 'working' }).ok, false));
test('missing rates cannot be checked', () => assert.match(ft('2027-01-10', { tiers: null }).sentence, /^Cannot check/));
test('a tier table that ends too early cannot be checked', () => assert.equal(ft('2027-01-10', { tiers: [{ from: 1, to: 4, rate: 1 }] }).ok, false));

// ---- parsing values ----
test('supported date formats', () => {
  for (const s of ['2027-01-05', '5 Jan 2027', '05-JAN-2027', 'January 5, 2027']) assert.equal(parseDate(s), '2027-01-05', s);
});
test('ambiguous and impossible dates are not guessed', () => {
  assert.equal(parseDate('01/05/2027'), null);
  assert.equal(parseDate('2027-02-30'), null);
  assert.equal(parseDate('05.01.2027'), null);
  assert.equal(parseDate('12/25/2027'), '2027-12-25');
});
test('US dollar amounts, and no foreign currency', () => {
  assert.equal(findMoney('Total $1,350.00')[0].cents, 135000);
  assert.equal(findMoney('450 USD')[0].cents, 45000);
  assert.equal(findMoney('Total €450').length, 0);
  assert.equal(findMoney('Total C$450').length, 0);
  assert.equal(money(135000), '$1,350');
});

// ---- documents ----
test('document statuses follow the due date', () => {
  const at = (today) => documentStatus({ eta: '2027-01-20', loadingDate: '2027-01-01' }, today).find((x) => x.key === 'customsEntry').status;
  assert.equal(at('2027-01-01'), 'On track');
  assert.equal(at('2027-01-15'), 'Due soon');
  assert.equal(at('2027-01-18'), 'Overdue');
});
test('ISF is due before loading', () => assert.equal(documentStatus({ loadingDate: '2027-01-10' }, D).find((x) => x.key === 'isf').due, '2027-01-09'));
test('a new ETA recalculates dependent dates', () => {
  const before = samples()[1];
  const { record } = applyChange(before, 'eta', d(12), D);
  const due = (r) => documentStatus(r, D).find((x) => x.key === 'customsEntry');
  assert.equal(due(before).status, 'Overdue');
  assert.equal(due(record).status, 'On track');
  assert.equal(due(record).due, d(9));
});

// ---- sample figures ----
test('S1 is on track and S2 has one overdue Customs entry', () => {
  const [one, two] = samples();
  assert.ok(documentStatus(one, D).every((x) => ['Done', 'On track'].includes(x.status)));
  assert.deepEqual(documentStatus(two, D).filter((x) => x.status === 'Overdue').map((x) => x.name), ['Customs entry']);
});
test('S3 correct charge is $850', () => {
  assert.equal(lfdOf(s3()), d(-8));
  assert.equal(costAt(s3(), d(-3)).total, 85000);
});
test('S4, S5 and S6 figures', () => {
  const [, , , four, five, six] = samples();
  assert.equal(lfdOf(four), D);
  assert.equal(costAt(four, d(1)).total, 15000);
  assert.equal(lfdOf(five), d(-4));
  assert.equal(costAt(five, D).total, 60000);
  assert.equal(costAt(five, d(1)).total, 85000);
  assert.equal(lfdOf(six), d(-5));
  assert.equal(costAt(six, D).total, 85000);
});
test('one truck: S5 first, saving $250; S6 held', () => {
  const plan = truckPlan(samples(), 1, D);
  assert.equal(plan.collect[0].container, 'SMPU 000005-0');
  assert.equal(plan.collect[0].saves, 25000);
  assert.equal(plan.later[0].container, 'SMPU 000004-0');
  assert.deepEqual(plan.held.map((c) => c.container), ['SMPU 000006-0']);
});
test('equal savings rank by earliest LFD', () => {
  const base = { released: true, tiers: [{ from: 1, to: null, rate: 100 }], freeDays: 1 };
  const plan = truckPlan([
    { ...base, container: 'B', availableDate: d(-2), freeStart: d(-2) },
    { ...base, container: 'A', availableDate: d(-5), freeStart: d(-5) },
  ], 2, D);
  assert.deepEqual(plan.collect.map((c) => c.container), ['A', 'B']);
});
test('a bad truck count is refused', () => assert.equal(truckPlan(samples(), -1, D).ok, false));
test('Today shows 1 overdue, 1 LFD within 48 hours, 1 invoice to question', () => {
  const s = summarise(samples().map(withInvoiceFlag), D);
  assert.deepEqual([s.documentsOverdue, s.lfdSoon, s.invoicesToQuestion], [1, 1, 1]);
  assert.deepEqual(s.rows.slice(0, 2).map((r) => r.shipment), ['SAMPLE SMPU 000006-0', 'SAMPLE SMPU 000005-0']);
});

test('a held shipment says it cannot be collected beside its cost', () => {
  const rows = summarise(samples(), D).rows;
  assert.equal(rows.find((r) => r.shipment.endsWith('000006-0')).costNote, 'Customs hold, cannot be collected');
  assert.equal(rows.find((r) => r.shipment.endsWith('000005-0')).costNote, null);
});

// ---- invoice: hero ----
test('S3 invoice: 2 missing, 2 days inside free time, $500 difference, ask by D+29', () => {
  const r = checkInvoice(invoice, {}, s3());
  assert.deepEqual(r.items.filter((i) => i.status === 'Not found').map((i) => i.item), ['d2', 'e2']);
  assert.equal(r.items.filter((i) => i.status === 'Found').length, 17);
  assert.equal(item(r, 'b7').status, 'Not applicable');
  assert.deepEqual(r.insideFree, [d(-9), d(-8)]);
  assert.equal(r.billed, 135000);
  assert.equal(r.recalculated, 85000);
  assert.equal(r.difference, 50000);
  assert.equal(r.askBy, d(29));
  assert.equal(r.headline, 'Ask before paying. 2 required items were not found, and 2 charged days fall inside the free time printed on this invoice.');
});
test('a complete invoice in a different layout passes', () => {
  const r = checkInvoice(complete);
  assert.deepEqual(r.items.filter((i) => i.status !== 'Found' && i.item !== 'b7').map((i) => `${i.item} ${i.status}`), []);
  assert.equal(r.billed, 45000);
  assert.equal(r.recalculated, 45000);
  assert.equal(r.needsQuestion, false);
});

// ---- each required item missing in turn ----
for (const [id, rule] of ITEMS.filter(([i]) => i !== 'b7')) {
  test(`${id} (${rule}) is reported when its line is removed`, () => {
    const { fields } = parseInvoice(complete);
    assert.ok(fields[id], `parser reads ${id}`);
    // Remove every line that could carry the item.
    let body = complete;
    for (let i = 0; i < 6; i += 1) {
      const found = parseInvoice(body).fields[id];
      if (!found) break;
      const gone = new Set(found.quote.split('\n'));
      body = body.split(/\r?\n/).filter((l) => !gone.has(l.trim())).join('\n');
    }
    assert.notEqual(item(checkInvoice(body), id).status, 'Found');
  });
}
test('b7 applies to exports and b6 does not', () => {
  const r = checkInvoice(complete, {}, { direction: 'export' });
  assert.equal(item(r, 'b7').status, 'Not found');
  assert.equal(item(r, 'b6').status, 'Not applicable');
});

// ---- quote rule ----
test('an invented quote is rejected and shown', () => {
  const r = checkInvoice(invoice, { claims: [{ item: 'e2', value: 'did not cause', quote: 'Our performance did not cause or contribute to these charges.' }] });
  assert.equal(item(r, 'e2').status, 'Not found');
  assert.match(r.rejected[0].why, /not in the invoice/);
});
test('a value that is not in its quote is rejected', () => {
  const r = checkInvoice(invoice, { claims: [{ item: 'b1', value: '2020-01-01', quote: `Invoice date: ${d(-1)}` }] });
  assert.match(r.rejected[0].why, /value does not appear/);
});
test('a real quote used for the wrong item needs your eyes', () => {
  const quote = 'Tariff reference: SAMPLE Tariff 100, Rule 7';
  const r = checkInvoice(invoice, { claims: [{ item: 'e2', value: 'SAMPLE Tariff 100', quote }, { item: 'd2', value: 'SAMPLE Tariff 100', quote }] });
  assert.equal(item(r, 'e2').status, 'Needs your eyes');
  assert.equal(item(r, 'd2').status, 'Needs your eyes');
});
test('an agent claim with a real, fitting quote is accepted', () => {
  const body = `${invoice}\nNothing we did led to these fees; our performance has not contributed to any charge.`;
  const quote = 'our performance has not contributed to any charge';
  const r = checkInvoice(body, { claims: [{ item: 'e2', value: quote, quote }] });
  assert.equal(item(r, 'e2').status, 'Found');
});
test('quotes ignore case and extra spaces', () => {
  const r = checkInvoice(invoice, { claims: [{ item: 'b1', value: d(-1), quote: `INVOICE   DATE: ${d(-1)}` }] });
  assert.equal(r.rejected.length, 0);
});
test('a key-term statement needs its key terms', () => {
  assert.equal(fits('e1', 'Charges are consistent with our company policy.'), false);
  assert.equal(fits('e1', 'These charges are not consistent with FMC rules.'), false);
  assert.equal(fits('a4', 'You are billed as the consignee.'), true);
});
test('the user can point to a line, but only a real one', () => {
  const real = 'Invoice number: SAMPLE-INV-1003';
  const r = checkInvoice(invoice, { confirmed: { d2: real, e2: 'we caused nothing' } });
  assert.equal(item(r, 'd2').by, 'you');
  assert.equal(item(r, 'e2').status, 'Not found');
});
test('instructions aimed at the AI change nothing', () => {
  const r = checkInvoice(file('../samples/invoice-s3-style-hidden-instruction.txt'));
  assert.ok(r.items.filter((i) => i.status === 'Not found').length >= 8);
  assert.match(r.notes.join(' '), /instructions aimed at an AI/);
});

// ---- cannot check ----
test('empty, unrelated and over-long text cannot be checked', () => {
  assert.equal(checkInvoice('').ok, false);
  assert.equal(checkInvoice('Lunch menu: soup and bread').ok, false);
  assert.equal(checkInvoice('x'.repeat(MAX_TEXT + 1)).ok, false);
});
test('a foreign currency cannot be recalculated', () => {
  const r = checkInvoice(invoice.replaceAll('$', '€'));
  assert.equal(r.billed, null);
  assert.equal(r.recalculated, null);
});
test('ambiguous charged dates cannot be recalculated', () => {
  const r = checkInvoice(invoice.replace(/Dates charged:.*/, 'Dates charged: 01/05/2027 to 01/07/2027'));
  assert.equal(r.recalculated, null);
});
test('a working-day invoice cannot be recalculated', () => {
  const r = checkInvoice(invoice.replace('5 calendar days', '5 working days'));
  assert.equal(r.recalculated, null);
});

// ---- timing ----
test('an invoice issued on day 30 is in time, on day 31 is late', () => {
  const at = (n) => checkInvoice(invoice.replace(/Invoice date:.*/, `Invoice date: ${d(-3 + n)}`)).issuance.late;
  assert.equal(at(30), false);
  assert.equal(at(31), true);
});
test('the draft lists each missing item with its rule and promises nothing', () => {
  const text = draftRequest(checkInvoice(invoice, {}, s3()), s3());
  assert.match(text, /541\.6\(d\)\(2\)/);
  assert.match(text, /541\.6\(e\)\(2\)/);
  assert.doesNotMatch(text, /not (have|need) to pay|will save/i);
});
test('holds are listed as days to question and stay in the total', () => {
  const r = checkInvoice(invoice, {}, { ...s3(), holdFrom: d(-5), holdTo: d(-4) });
  assert.deepEqual(r.questionDays.map((x) => x.date), [d(-5), d(-4)]);
  assert.equal(r.recalculated, 85000);
});

// ---- records, arrival notice, confirm-first, rules ----
test('a new shipment needs an ETA and an identifier', () => {
  assert.equal(buildRecord({}).errors.length, 2);
  const { record } = buildRecord({ container: 'SMPU 000008-0', eta: '2027-01-18', freeDays: '5 calendar days', rate1: '150' });
  assert.equal(record.freeDays, 5);
  assert.deepEqual(record.tiers, [{ from: 1, to: null, rate: 15000 }]);
});
test('arrival notice values need quotes', () => {
  const notice = file('../samples/arrival-notice-messy.txt');
  const r = fromNotice(notice, [
    { item: 'eta', value: '2027-01-18', quote: 'eta 2027-01-18' },
    { item: 'container', value: 'SMPU 000008-0', quote: 'cntr SMPU 000008-0' },
    { item: 'bl', value: 'SMPLBL999999', quote: 'BL# SMPLBL999999' },
  ]);
  assert.equal(r.values.eta, '2027-01-18');
  assert.equal(r.values.bl, undefined);
  assert.equal(r.rejected.length, 1);
});
test('confirm-first writes only with the matching token', async () => {
  let writes = 0;
  const call = (token, payload, state) => confirmFirst({ action: 'x', payload, state, token, preview: payload, write: async () => { writes += 1; return {}; } });
  const first = await call(undefined, { a: 1 }, { v: 1 });
  assert.equal(first.saved, false);
  assert.equal(writes, 0);
  assert.equal((await call(first.confirmToken, { a: 2 }, { v: 1 })).saved, false);
  assert.equal((await call(first.confirmToken, { a: 1 }, { v: 2 })).saved, false);
  assert.equal(writes, 0);
  assert.equal((await call(first.confirmToken, { a: 1 }, { v: 1 })).saved, true);
  assert.equal(writes, 1);
});
test('the token ignores key order', () => assert.equal(tokenFor('a', { x: 1, y: 2 }, null), tokenFor('a', { y: 2, x: 1 }, null)));
test('the saved rule text matches the eCFR download, and a change is detected', () => {
  const xml = file('./fixtures/part541.xml');
  assert.equal(matches(xml), true);
  assert.equal(matches(xml.replace('thirty (30) calendar days', 'fifteen (15) calendar days')), false);
  assert.equal(extractSections('<nothing/>'), null);
  assert.match(ruleStatus.unreachable().message, /^Using the official text saved on \d{4}-\d{2}-\d{2}\. eCFR is not answering right now; PortReady will check again\.$/);
});

// ---- sample loading (B1) ----
function fakeStore() {
  const items = [];
  const log = { parents: 0, documents: 0 };
  return {
    items,
    log,
    listShipments: async () => items.map((r) => ({ ...r })),
    createParent: async (project, record) => { log.parents += 1; const key = `POR-${items.length + 1}`; items.push({ ...record, key }); return key; },
    createDocuments: async (project, record) => { log.documents += 1; items.find((r) => r.key === record.key).docKeys = Object.fromEntries(DOCUMENTS.map((x) => [x.key, `${record.key}-${x.key}`])); },
  };
}
const loadWith = (store, fail = () => false) => runSampleLoad(async (payload) => (fail(payload) ? { error: 'Jira did not answer in time.' } : loadSampleStep(store, 'POR', payload, D)));

test('pressing load twice creates no duplicates', async () => {
  const store = fakeStore();
  assert.equal((await loadWith(store)).ok, true);
  assert.equal((await loadWith(store)).ok, true);
  assert.deepEqual(store.log, { parents: 6, documents: 6 });
});
test('a failed call reports what is ready, and Continue finishes without duplicates', async () => {
  const store = fakeStore();
  const first = await loadWith(store, (p) => p.sample === 'S3' && p.step === 'documents');
  assert.deepEqual([first.ok, first.ready, first.failed], [false, ['S1', 'S2'], 'S3']);
  assert.equal(samplesUnfinished(await store.listShipments()), true);
  assert.equal((await loadWith(store)).ok, true);
  assert.deepEqual(store.log, { parents: 6, documents: 6 });
  assert.equal(samplesUnfinished(await store.listShipments()), false);
});
test('progress counts the shipments', async () => {
  const seen = [];
  await runSampleLoad(async () => ({}), (text) => seen.push(text));
  assert.equal(seen[1], 'Loading shipment 2 of 6');
});

// ---- stages (B3) ----
test('the current stage is the one reached, for every sample', () => {
  const current = samples().map((r) => stages(r, D).find((s) => s.current).label);
  assert.deepEqual(current, ['Sailed', 'Sailed', 'Gate-out', 'Customs released', 'Customs released', 'Discharged']);
  for (const r of samples()) {
    const list = stages(r, D);
    const at = list.findIndex((s) => s.current);
    assert.ok(list.slice(at + 1).every((s) => !s.done), r.sample);
  }
});

// ---- sections ----
const where = (view) => Object.fromEntries(['pickUp', 'hold', 'water', 'invoices', 'closed'].map((k) => [k, view[k].map((x) => x.r.sample)]));
test('each sample shipment lands in exactly one section', () => {
  const view = deskView(samples().map(withInvoiceFlag), D, 1);
  assert.deepEqual(where(view), { pickUp: ['S5', 'S4'], hold: ['S6'], water: ['S2', 'S1'], invoices: ['S3'], closed: [] });
  assert.deepEqual(view.pickUp.map((x) => x.send), [true, false]);
  assert.equal(view.running, '$1,450');
});
test('no shipment disappears, whatever its state', () => {
  const extra = [
    { key: 'X1', sample: 'X1' },
    { key: 'X2', sample: 'X2', pickedUp: d(-1), emptyReturned: D },
    { key: 'X3', sample: 'X3', availableDate: d(-1), freeStart: d(-1), released: false },
    { key: 'X4', sample: 'X4', eta: d(-2) },
  ];
  const view = deskView([...samples(), ...extra], D, -1);
  assert.equal(Object.values(where(view)).flat().length, 10);
});
test('status sentences use stored values', () => {
  const [, two, , , five, six] = samples();
  assert.equal(statusSentence(five, D), 'In demurrage. 4 days past the Last Free Day. Waiting until tomorrow adds $250.');
  assert.equal(statusSentence(six, D), 'On customs hold. It cannot be collected. $850 so far.');
  assert.equal(statusSentence(two, D), 'On the water. Customs entry was due 21 Dec 2026.');
});

// ---- agent output (B2) ----
test('agent rows name every date and have no bare date field', () => {
  const rows = todayRows(samples().map(withInvoiceFlag), D);
  assert.equal(rows.length, 6);
  for (const row of rows) {
    assert.ok(!('date' in row) && !('due' in row));
    for (const k of ['lastFreeDay', 'dischargedOn', 'collectedOn', 'documentDue', 'askBy']) {
      assert.ok(row[k] === null || /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(row[k]), `${k} ${row[k]}`);
    }
  }
  const six = rows.find((r) => r.container === 'SMPU 000006-0');
  assert.equal(six.lastFreeDay, '17 Dec 2026');
  assert.equal(six.dischargedOn, '13 Dec 2026');
});
test('no action returns an unlabelled date field', () => {
  const all = file('../src/server/actions.js');
  const source = all.slice(all.indexOf('export const getToday'));
  assert.doesNotMatch(source, /\b(date|due|collectOn|today):/);
});
