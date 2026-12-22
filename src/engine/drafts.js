// Drafts built by code templates. A value is either stored (or computed by code) or marked NEEDED.
import { shortDate } from './core.js';
import { documentStatus, lfdOf } from './shipment.js';

export const DRAFT_TYPES = {
  'isf-sheet': { title: 'Importer Security Filing sheet', doc: 'isf' },
  'broker-instructions': { title: 'Entry instructions for the customs broker', doc: 'customsEntry' },
  'delivery-order': { title: 'Delivery order to the trucker', doc: 'deliveryOrder' },
  'supplier-chaser': { title: 'Request to the supplier', doc: 'commercialInvoice' },
  'arrival-notice-request': { title: 'Request to the carrier for the arrival notice', doc: 'arrivalNotice' },
  'hold-inquiry': { title: 'Hold inquiry to the customs broker', doc: 'customsRelease' },
};
export const DIRECT = '[Give this number to your broker directly]';

export function prepareDocument(type, record, today) {
  const spec = DRAFT_TYPES[type];
  if (!spec) return { error: `Unknown document type. Use one of: ${Object.keys(DRAFT_TYPES).join(', ')}.` };
  const missing = [];
  const values = [];
  // One line per value, so stored text cannot pose as part of the template.
  const v = (value, label) => {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!text) {
      if (!missing.includes(label)) missing.push(label);
      return `[NEEDED: ${label}]`;
    }
    values.push(text);
    return text;
  };
  const date = (iso, label) => v(iso ? shortDate(iso) : '', label);
  const t = record.trade || {};
  const container = () => v(record.container, 'container number');
  const bl = () => v(record.bl, 'bill of lading number');
  const vessel = () => `${v(record.vessel, 'vessel name')}${record.voyage ? `, voyage ${v(record.voyage, 'voyage')}` : ''}`;
  const facts = () => [`Container: ${container()}`, `Bill of lading: ${bl()}`, `Vessel: ${vessel()}`, `ETA: ${date(record.eta, 'ETA')}`];
  const papers = documentStatus(record, today);
  const have = (key) => papers.find((d) => d.key === key).status === 'Done';

  let lines;
  if (type === 'isf-sheet') {
    lines = [
      ...facts(), '',
      'The ten elements of 19 CFR 149.3(a):',
      `1. Seller: ${v(t.seller, 'seller name and address')}`,
      `2. Buyer: ${v(t.buyer, 'buyer name and address')}`,
      `3. Importer of record number: ${DIRECT}. Importer: ${v(t.importerName, 'importer name')}`,
      `4. Consignee number(s): ${DIRECT}. Consignee: ${v(t.consigneeName, 'consignee name')}`,
      `5. Manufacturer (or supplier): ${v(t.manufacturer, 'manufacturer name')}, ${v(t.manufacturerAddress, 'manufacturer address')}`,
      `6. Ship to party: ${v(t.shipTo, 'ship-to name and address')}`,
      `7. Country of origin: ${v(t.origin, 'country of origin')}`,
      `8. Commodity HTSUS number: ${v(t.hts, 'HTS number, at least six digits')}`,
      `9. Container stuffing location: ${v(t.stuffingLocation, 'container stuffing location name and address')}`,
      `10. Consolidator (stuffer): ${v(t.consolidator, 'consolidator name and address')}`,
    ];
  } else if (type === 'broker-instructions') {
    const listed = [['billOfLading', 'Evidence of right to make entry (bill of lading)'], ['commercialInvoice', 'Commercial invoice'], ['packingList', 'Packing list']];
    lines = [
      'Please prepare the entry (CBP Form 3461 or electronic equivalent) for this shipment.', '',
      ...facts(),
      `Importer: ${v(t.importerName, 'importer name')}`,
      `Consignee: ${v(t.consigneeName, 'consignee name')}`,
      `Goods: ${v(t.goods, 'goods description')}`,
      `Country of origin: ${v(t.origin, 'country of origin')}`,
      `HTS number: ${v(t.hts, 'HTS number')}`,
      `Customs value (USD): ${v(t.customsValue, 'customs value in USD')}`,
      'Importer and consignee numbers: I will give them to you directly.', '',
      'Entry papers, 19 CFR 142.3(a):',
      ...listed.map(([key, name]) => `- ${name}: ${have(key) ? 'received' : v('', name.toLowerCase())}`),
      '- Other agency documents, 142.3(a)(5): please tell us if these goods need any.',
      `- US party to identify on the entry documents, 19 CFR 142.3(a)(6): ${v(t.importerName || t.shipTo, 'US party name and street address')}`,
    ];
  } else if (type === 'delivery-order') {
    lines = [
      'Please collect this container.', '',
      `Container: ${container()}`,
      `Bill of lading: ${bl()}`,
      `Vessel: ${vessel()}`,
      `Port of discharge: ${v(record.port, 'port of discharge')}`,
      `Terminal pickup location: ${v('', 'terminal name and pickup reference')}`,
      `Last Free Day: ${date(lfdOf(record), 'Last Free Day')}`,
      `Deliver to: ${v(t.shipTo, 'ship-to name and address')}`,
      `Customs release: ${record.released && !record.hold ? 'received' : v('', 'customs release')}`,
      `Empty return: ${v('', 'empty return location and last day')}`,
      'Tell us the gate-out time and the empty return time.',
    ];
  } else if (type === 'supplier-chaser') {
    const wanted = papers.filter((d) => ['commercialInvoice', 'packingList'].includes(d.key) && d.status !== 'Done').map((d) => d.name);
    const facts2 = [['seller', 'seller name and address'], ['manufacturer', 'manufacturer name'], ['manufacturerAddress', 'manufacturer address'], ['origin', 'country of origin'], ['hts', 'HTS number'], ['stuffingLocation', 'container stuffing location'], ['consolidator', 'consolidator name and address'], ['goods', 'goods description']].filter(([k]) => !t[k]).map(([, l]) => l);
    const asks = [...wanted, ...facts2];
    lines = [
      `To: ${v(t.seller, 'seller name and address')}`, '',
      `About container ${container()}, bill of lading ${bl()}.`,
      asks.length ? 'Please send us:' : 'We have the papers and facts we need. No request is required.',
      ...asks.map((a) => `- ${a}`),
      '', 'The commercial invoice must be in English and show what 19 CFR 141.86 requires.',
    ];
  } else if (type === 'arrival-notice-request') {
    lines = ['Please send the arrival notice for this shipment, with the free time and the daily rates.', '', ...facts(), `Port of discharge: ${v(record.port, 'port of discharge')}`];
  } else {
    lines = [
      record.hold ? `This container is on ${v(record.hold, 'hold type').toLowerCase()}. Please tell us the reason, what you need from us, and when you expect release.` : 'No hold is recorded for this container.',
      '', ...facts(),
      `Hold recorded on: ${date(record.holdFrom, 'date the hold started')}`,
      `Last Free Day: ${date(lfdOf(record), 'Last Free Day')}`,
    ];
  }

  const ready = missing.length === 0;
  const status = ready ? 'Ready to send after your review' : 'Not ready to send';
  const text = [
    `${spec.title}${record.sample ? ' (SAMPLE)' : ''}`,
    'DRAFT, prepared by PortReady from Jira',
    `Status: ${status}`,
    '',
    ...lines,
    '',
    'Still needed:',
    ...(ready ? ['- Nothing'] : missing.map((m) => `- ${m}`)),
  ].join('\n');
  return { type, title: spec.title, doc: spec.doc, text, missing, values, ready, status };
}
