// Trade details. Tax ID and Social Security numbers are never stored.
import { findMoney, hasForeignCurrency } from './core.js';

export const TRADE_FIELDS = [
  ['seller', 'Seller name and address'],
  ['buyer', 'Buyer name and address'],
  ['importerName', 'Importer name'],
  ['consigneeName', 'Consignee name'],
  ['manufacturer', 'Manufacturer name'],
  ['manufacturerAddress', 'Manufacturer address'],
  ['shipTo', 'Ship-to name and address'],
  ['origin', 'Country of origin'],
  ['goods', 'Goods description'],
  ['hts', 'HTS number (6 digits or more)'],
  ['stuffingLocation', 'Container stuffing location'],
  ['consolidator', 'Consolidator name and address'],
  ['customsValue', 'Customs value in USD'],
  ['dutyRate', 'Duty rate in percent'],
];

const ID_NUMBER = /\b\d{3}-\d{2}-\d{4}\b|\b\d{2}-\d{7}(\d{2})?\b|\b\d{9}\b/;

/** input: {key: text}. Returns {trade} or {errors}. An empty string clears a value. */
export function buildTrade(input, current = {}) {
  const trade = { ...current };
  const errors = [];
  for (const [key, label] of TRADE_FIELDS) {
    if (input?.[key] === undefined || input[key] === null) continue;
    const raw = String(input[key]).replace(/\s+/g, ' ').trim();
    if (!raw) { delete trade[key]; continue; }
    if (raw.length > 200) errors.push(`${label} is too long.`);
    else if (key !== 'customsValue' && ID_NUMBER.test(raw)) errors.push('Do not enter tax ID or Social Security numbers. Give them to your broker directly.');
    else if (key === 'hts') {
      const digits = raw.replace(/[.\s]/g, '');
      if (!/^\d{6,10}$/.test(digits)) errors.push('The HTS number needs 6 to 10 digits.');
      else trade.hts = raw;
    } else if (key === 'customsValue') {
      const found = hasForeignCurrency(raw) ? [] : findMoney(raw.startsWith('$') || /USD/i.test(raw) ? raw : `$${raw}`);
      if (found.length !== 1 || !/^[\s$USD\d,.]+$/i.test(raw)) errors.push('Cannot check the customs value. Give one amount in US dollars.');
      else trade.customsValue = String(found[0].cents / 100);
    } else if (key === 'dutyRate') {
      const m = /^(\d{1,3}(\.\d{1,4})?)\s*%?$/.exec(raw);
      if (!m) errors.push('Cannot check the duty rate. Give a percentage such as 3.5.');
      else trade.dutyRate = m[1];
    } else trade[key] = raw;
  }
  return errors.length ? { errors } : { trade };
}

const WHO = 'Sample Overseas Goods Ltd, 1 Example Road, Sample Harbour City';
const HOME = 'Example Importing Co (SAMPLE), 2 Example Street, Port Sample East';

/** Clearly fictional. S1 keeps two real gaps: manufacturer address and stuffing location. */
export function sampleTrade(id) {
  const base = {
    seller: WHO,
    buyer: HOME,
    importerName: 'Example Importing Co (SAMPLE)',
    consigneeName: 'Example Importing Co (SAMPLE)',
    manufacturer: 'Sample Fabrication Works',
    manufacturerAddress: '3 Example Lane, Sample Harbour City',
    shipTo: 'Sample Warehouse, 4 Example Yard, Port Sample East',
    origin: 'Sampleland (fictional)',
    goods: 'Sample household articles (fictional)',
    hts: '0000.00',
    stuffingLocation: 'Sample Packing Shed, 5 Example Quay, Sample Harbour City',
    consolidator: 'Sample Consolidators, 6 Example Quay, Sample Harbour City',
    customsValue: { S1: '18000', S2: '50000', S3: '32000', S4: '12000', S5: '27000', S6: '41000' }[id],
  };
  if (id === 'S1') { delete base.manufacturerAddress; delete base.stuffingLocation; }
  return base;
}

/** Samples loaded before trade details existed get them without a reload. */
export const withSampleTrade = (record) =>
  (record.sample && !record.trade && sampleTrade(record.sample).customsValue ? { ...record, trade: sampleTrade(record.sample) } : record);
