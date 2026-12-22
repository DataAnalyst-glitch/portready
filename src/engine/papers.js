// Every paper for one shipment, in the order it is needed.
import { addDays, shortDate } from './core.js';
import { documentStatus, lfdOf } from './shipment.js';
import { TRADE_FIELDS } from './trade.js';
import { rule } from '../rules/index.js';

export const DEPENDS_NOTE = 'Depends on the goods: other agency documents, 19 CFR 142.3(a)(5). Ask your customs broker.';
export const ENTRY_SUMMARY_DUE = 'Within 10 working days after entry, if not filed with the entry (19 CFR 142.12(b))';
export const PORT_NOTE = 'These federal papers are the same at every US seaport. Terminal charges depend on the terminal\'s own tariff, which you enter.';

const tradeLabel = Object.fromEntries(TRADE_FIELDS);
const lacking = (r, keys) => keys.filter((k) => !r.trade?.[k]).map((k) => tradeLabel[k]);

// key, rules, short reason, who, trade facts it needs, draft type
const PAPERS = [
  ['commercialInvoice', ['commercialInvoice', 'invoiceContents'], 'Entry needs it, and it must show set facts', 'Supplier', ['seller', 'buyer', 'goods', 'origin', 'customsValue'], 'supplier-chaser'],
  ['packingList', ['packingList', 'packingDetail'], 'Entry needs it where appropriate', 'Supplier', ['goods'], 'supplier-chaser'],
  ['billOfLading', ['rightToEnter'], 'Usually your evidence of the right to make entry', 'Carrier', [], null],
  ['isf', ['isfTiming', 'isfElements', 'isfStuffing'], 'Due before loading', 'You or your customs broker', ['seller', 'buyer', 'manufacturer', 'manufacturerAddress', 'shipTo', 'origin', 'hts', 'stuffingLocation', 'consolidator'], 'isf-sheet'],
  ['arrivalNotice', [], 'Tells you the vessel is arriving', 'Carrier', [], 'arrival-notice-request'],
  ['customsEntry', ['entryForm', 'entryTime'], 'Secures release; within 15 calendar days after landing', 'Customs broker', ['importerName', 'consigneeName', 'hts', 'customsValue'], 'broker-instructions'],
  ['customsRelease', ['entryDocs'], 'No release, no pickup', 'CBP, through your broker', [], 'hold-inquiry'],
  ['deliveryOrder', [], 'Sends the trucker to collect', 'Your broker or forwarder', ['shipTo'], 'delivery-order'],
];

export function documentPlan(record, today) {
  const statuses = documentStatus(record, today);
  const landing = record.availableDate || record.eta;
  const rows = PAPERS.map(([key, ids, reason, who, needs, draft]) => {
    const doc = statuses.find((d) => d.key === key);
    const rules = ids.map(rule).filter(Boolean);
    // ISF facts stay listed after it is marked done: a filing must be updated when facts arrive (149.2(d)).
    const missing = doc.status === 'Done' && key !== 'isf' ? [] : lacking(record, needs);
    if (key === 'deliveryOrder' && doc.status !== 'Done' && !lfdOf(record)) missing.push('Last Free Day');
    return {
      key,
      paper: doc.name,
      why: rules.length ? `${reason} (${rules.map((r) => r.rule).join(', ')})` : `${reason} (Trade practice)`,
      tradePractice: !ids.length,
      rules,
      who,
      documentDue: doc.due,
      legalDeadline: key === 'customsEntry' && landing ? addDays(landing, 15) : null,
      status: doc.status,
      missing,
      draft: key === 'customsRelease' && !record.hold ? null : draft,
    };
  });
  const summary = rule('summaryTime');
  rows.splice(7, 0, {
    key: 'entrySummary',
    paper: 'Entry summary and estimated duties',
    why: `Entry summary with estimated duties (${summary.rule})`,
    dueText: ENTRY_SUMMARY_DUE,
    tradePractice: false,
    rules: [summary],
    who: 'Customs broker',
    documentDue: null,
    legalDeadline: null,
    status: 'Not tracked here',
    missing: [],
    draft: null,
  });
  return rows;
}

export const planForAgent = (record, today) => ({
  container: record.container,
  papers: documentPlan(record, today).map((p) => ({
    paper: p.paper,
    why: p.why,
    quotes: p.rules.map((r) => ({ rule: r.rule, quote: r.quote, link: r.url })),
    whoProvides: p.who,
    documentDue: p.documentDue ? shortDate(p.documentDue) : p.dueText || null,
    legalDeadline: p.legalDeadline ? shortDate(p.legalDeadline) : null,
    status: p.status,
    missing: p.missing,
  })),
  alsoAsk: DEPENDS_NOTE,
  everyPort: PORT_NOTE,
});
