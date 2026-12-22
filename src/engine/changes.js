// Building and changing shipment records. Pure: the caller saves the result.
import { findMoney, hasForeignCurrency, isDate, parseDate, shortDate } from './core.js';
import { checkInvoice, quoteInText, valueInQuote } from './invoice.js';
import { DOCUMENTS } from './shipment.js';
import { TRADE_FIELDS, buildTrade } from './trade.js';

export const CHANGES = ['eta', 'document-done', 'available', 'customs-released', 'customs-hold', 'picked-up', 'empty-returned', 'terminal-closed', 'trade-details'];

export function applyChange(record, change, value, today) {
  const next = { ...record, docsDone: { ...record.docsDone } };
  const text = String(value || '').trim();
  const date = text ? parseDate(text) : today;
  const needDate = () => (date ? null : { error: 'Cannot check that date. Write it like 2027-01-05.' });
  switch (change) {
    case 'eta':
      if (!text || !date) return { error: 'Give the new ETA like 2027-01-05.' };
      next.eta = date;
      return { record: next, summary: `ETA changes from ${shortDate(record.eta)} to ${shortDate(date)}. Dependent due dates move with it.` };
    case 'document-done': {
      const wanted = text.toLowerCase();
      const doc = DOCUMENTS.find((d) => d.key.toLowerCase() === wanted || d.name.toLowerCase() === wanted);
      if (!doc) return { error: `Unknown document. Use one of: ${DOCUMENTS.map((d) => d.name).join(', ')}.` };
      next.docsDone[doc.key] = today;
      return { record: next, summary: `${doc.name} is marked done.`, document: doc.key };
    }
    case 'available':
      if (needDate()) return needDate();
      next.availableDate = date;
      next.freeStart = next.freeStart || date;
      return { record: next, summary: `Container available ${shortDate(date)}. Free time starts ${shortDate(next.freeStart)}.` };
    case 'customs-released':
      next.released = true;
      next.hold = null;
      if (next.holdFrom && !next.holdTo) next.holdTo = date || today;
      next.docsDone.customsRelease = today;
      return { record: next, summary: 'Customs release is recorded.', document: 'customsRelease' };
    case 'customs-hold':
      next.released = false;
      next.hold = 'Customs hold';
      next.holdFrom = today;
      next.holdTo = null;
      delete next.docsDone.customsRelease;
      return { record: next, summary: 'Customs hold is recorded.' };
    case 'picked-up':
      if (needDate()) return needDate();
      next.pickedUp = date;
      return { record: next, summary: `Gate-out recorded on ${shortDate(date)}.` };
    case 'empty-returned':
      if (needDate()) return needDate();
      next.emptyReturned = date;
      return { record: next, summary: `Empty return recorded on ${shortDate(date)}.` };
    case 'terminal-closed':
      if (!text || !date) return { error: 'Give the closed date like 2027-01-05.' };
      next.closedDates = [...new Set([...(record.closedDates || []), date])].sort();
      return { record: next, summary: `Terminal closed on ${shortDate(date)} is recorded.` };
    case 'trade-details': {
      let input;
      try { input = JSON.parse(text); } catch { return { error: `Give the trade details as a JSON object with keys: ${TRADE_FIELDS.map(([k]) => k).join(', ')}.` }; }
      const built = buildTrade(input, record.trade);
      if (built.errors) return { error: built.errors.join(' ') };
      next.trade = built.trade;
      const changed = TRADE_FIELDS.filter(([k]) => built.trade[k] !== record.trade?.[k]).map(([k, label]) => `${label}: ${built.trade[k] || '(cleared)'}`);
      if (!changed.length) return { error: 'No trade detail changes.' };
      return { record: next, summary: `Trade details change. ${changed.join('; ')}.` };
    }
    default:
      return { error: `Unknown change. Use one of: ${CHANGES.join(', ')}.` };
  }
}

export const RECORD_FIELDS = ['vessel', 'voyage', 'bl', 'container', 'port', 'loadingDate', 'eta', 'availableDate', 'freeDays'];
const DATE_FIELDS = ['loadingDate', 'eta', 'availableDate'];

/** input: plain values. Returns {record} or {errors}. */
export function buildRecord(input) {
  const errors = [];
  const record = { v: 1, sample: null, direction: 'import', dayType: 'calendar', released: false, docsDone: {} };
  for (const key of RECORD_FIELDS) {
    const raw = String(input[key] ?? '').trim();
    if (!raw) { record[key] = null; continue; }
    if (raw.length > 100) errors.push(`${key} is too long.`);
    if (DATE_FIELDS.includes(key)) {
      record[key] = parseDate(raw) || (isDate(raw) ? raw : null);
      if (!record[key]) errors.push(`Cannot check the date for ${key}. Write it like 2027-01-05.`);
    } else if (key === 'freeDays') {
      const m = /^(\d{1,3})(\s*(calendar\s+)?days?)?$/i.exec(raw);
      record[key] = m ? +m[1] : null;
      if (!m) errors.push('Cannot check the free days. Give a number of calendar days.');
    } else record[key] = raw;
  }
  if (!record.container && !record.bl) errors.push('Give a container number or a B/L number.');
  if (!record.eta) errors.push('Give the ETA.');
  record.freeStart = record.availableDate;
  const rate = (value) => {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    if (hasForeignCurrency(raw)) return NaN;
    const found = findMoney(raw.startsWith('$') || /USD/i.test(raw) ? raw : `$${raw}`);
    return found.length === 1 ? found[0].cents : NaN;
  };
  const first = rate(input.rate1);
  const after = rate(input.rate2);
  if (Number.isNaN(first) || Number.isNaN(after)) errors.push('Cannot check the daily rate. Use US dollars.');
  else if (first !== null) {
    const days = parseInt(input.tierDays, 10);
    record.tiers = after !== null && days > 0
      ? [{ from: 1, to: days, rate: first }, { from: days + 1, to: null, rate: after }]
      : [{ from: 1, to: null, rate: first }];
  }
  record.tiers = record.tiers || null;
  return errors.length ? { errors } : { record };
}

/** Values claimed by an agent from an arrival notice. Only quoted values are used. */
export function fromNotice(noticeText, claims) {
  const values = {};
  const accepted = [];
  const rejected = [];
  for (const claim of Array.isArray(claims) ? claims : []) {
    const item = claim?.item;
    const bad = (why) => rejected.push({ item: String(item), value: String(claim?.value ?? ''), quote: String(claim?.quote ?? ''), why });
    if (![...RECORD_FIELDS, 'rate1', 'rate2', 'tierDays'].includes(item)) bad('Unknown field.');
    else if (!quoteInText(noticeText, claim.quote)) bad('The quote is not in the arrival notice.');
    else if (!valueInQuote(claim.value, claim.quote)) bad('The value does not appear in the quote.');
    else {
      values[item] = String(claim.value);
      accepted.push({ item, value: String(claim.value), quote: String(claim.quote) });
    }
  }
  return { values, accepted, rejected };
}

/** Adds invoiceFlag to a record whose saved invoice raises a question. */
export function withInvoiceFlag(record) {
  if (!record.invoiceText) return record;
  const result = checkInvoice(record.invoiceText, { confirmed: record.invoiceConfirmed || {} }, record);
  return result.ok && result.needsQuestion ? { ...record, invoiceFlag: { askBy: result.askBy } } : record;
}
