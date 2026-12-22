// SAMPLE data. Every name is invented. Dates are relative to the day the sample is loaded.
import { addDays } from './core.js';
import { DOCUMENTS } from './shipment.js';
import { sampleTrade } from './trade.js';

export const SAMPLE_TIERS = [
  { from: 1, to: 4, rate: 15000 },
  { from: 5, to: null, rate: 25000 },
];

export function sampleInvoice(D) {
  const d = (n) => addDays(D, n);
  return `SAMPLE DEMURRAGE INVOICE (not a real charge)
Invoice number: SAMPLE-INV-1003
Invoice date: ${d(-1)}
Payment due date: ${d(14)}
Billed to: Example Importing Co (SAMPLE)
Basis for billing: You are billed as the consignee named on the bill of lading and are responsible for these charges.
Bill of lading: SMPLBL000003
Container number: SMPU 000003-0
Port of discharge: Port Sample East
Container availability date: ${d(-12)}
Free time allowed: 5 calendar days
Free time start date: ${d(-12)}
Free time end date: ${d(-8)}
Dates charged: ${d(-9)} to ${d(-3)}
Tariff reference: SAMPLE Tariff 100, Rule 7
Rate: days 1-4 at $150 per day; day 5 onward at $250 per day
Total amount due: $1,350.00
Questions, mitigation, refund or waiver requests: billing@sampleline.example
Timeframes: Request mitigation, refund or waiver within 30 calendar days of the invoice date. We resolve requests within 30 calendar days of receipt.
The charges are consistent with Federal Maritime Commission rules on demurrage and detention, including 46 CFR Part 541 and 545.5.`;
}

export function sampleShipments(D) {
  const d = (n) => addDays(D, n);
  const allDone = (except = []) =>
    Object.fromEntries(DOCUMENTS.filter((x) => !except.includes(x.key)).map((x) => [x.key, D]));
  const make = (n, extra) => ({
    v: 1,
    sample: `S${n}`,
    direction: 'import',
    vessel: `Sample Vessel ${['Alder', 'Birch', 'Cedar', 'Dune', 'Elm', 'Fern'][n - 1]}`,
    voyage: `SV${100 + n}`,
    bl: `SMPLBL00000${n}`,
    container: `SMPU 00000${n}-0`,
    port: 'Port Sample East',
    freeDays: 5,
    tiers: SAMPLE_TIERS,
    dayType: 'calendar',
    released: false,
    trade: sampleTrade(`S${n}`),
    ...extra,
  });
  const arrived = (n, start, extra) =>
    make(n, { loadingDate: d(start - 20), eta: d(start), availableDate: d(start), freeStart: d(start), released: true, docsDone: allDone(), ...extra });
  return [
    make(1, { loadingDate: d(-8), eta: d(14), docsDone: { commercialInvoice: D, packingList: D, billOfLading: D, isf: D } }),
    make(2, { loadingDate: d(-20), eta: d(2), docsDone: { commercialInvoice: D, packingList: D, billOfLading: D, isf: D, arrivalNotice: D } }),
    { ...arrived(3, -12, { pickedUp: d(-3) }), invoiceText: sampleInvoice(D) },
    arrived(4, -3, { freeDays: 4 }),
    arrived(5, -8, {}),
    arrived(6, -9, { released: false, hold: 'Customs hold', holdFrom: d(-9), docsDone: allDone(['customsRelease', 'deliveryOrder']) }),
  ];
}
