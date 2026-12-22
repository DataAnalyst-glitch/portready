import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleShipments } from '../src/engine/samples.js';
import { DRAFT_TYPES, prepareDocument } from '../src/engine/drafts.js';
import { draftPdf } from '../src/engine/pdf.js';

const D = '2026-12-22';
const samples = sampleShipments(D).map((r, i) => ({ ...r, key: `ID-${i + 1}` }));
const make = (type, record, text) => draftPdf({ type, title: DRAFT_TYPES[type].title, text: text ?? prepareDocument(type, record, D).text, record, today: D });

test('a complete document is one page with a file name', async () => {
  const out = await make('broker-instructions', samples[1]);
  assert.equal(out.pages, 1);
  assert.deepEqual(out.missing, []);
  assert.equal(out.name, 'broker-instructions-SMPU-000002-0-2026-12-22.pdf');
  assert.equal(Buffer.from(out.bytes.slice(0, 5)).toString(), '%PDF-');
});
test('missing items are listed for the warning', async () => {
  const out = await make('isf-sheet', samples[0]);
  assert.deepEqual(out.missing, ['manufacturer address', 'container stuffing location name and address']);
});
test('long text runs on to a second page', async () => {
  const out = await make('broker-instructions', samples[1], `Letter:\n${'One more line of text.\n'.repeat(80)}`);
  assert.equal(out.pages, 2);
});
test('characters the font cannot print are refused, not changed', async () => {
  const out = await make('broker-instructions', samples[1], 'Seller: 上海');
  assert.match(out.error, /cannot print/);
});
test('every document type makes a PDF', async () => {
  for (const type of Object.keys(DRAFT_TYPES)) assert.ok((await make(type, samples[1])).bytes.length > 500, type);
});
