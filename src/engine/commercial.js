// A supplier's commercial invoice against 19 CFR 141.86(a). No quote, no tick. Nothing is stored.
import { findMoney } from './core.js';
import { MAX_TEXT, quoteInText, valueInQuote } from './invoice.js';
import { rule } from '../rules/index.js';

// [id, name, what a line must look like to count]
export const CI_ITEMS = [
  ['1', 'Port of entry', /port of (entry|discharge|destination)|destination port/i],
  ['2', 'Sale: time, place, seller and buyer', /(sold (to|by)|seller|buyer|shipper|consignee)/i],
  ['3', 'Detailed description, grade, marks and numbers', /(description|goods|marks)/i],
  ['4', 'Quantities in weights and measures', /\b\d+([.,]\d+)?\s*(pcs|pieces?|units?|sets?|cartons?|ctns?|kg|kgs|lbs?|mt|tons?|meters?|m3|cbm|dozen)\b|quantity\D*\d/i],
  ['5', 'Purchase price of each item, in the purchase currency', /(unit price|price)/i],
  ['6', 'Value of each item, if the goods were not bought', /(value (for customs|of each)|unit value|no commercial value)/i],
  ['7', 'Currency', /(currency|\bUSD\b|\bEUR\b|\bGBP\b|\bCNY\b|\bINR\b|\bJPY\b|US dollars?)/i],
  ['8', 'All charges itemized (freight, insurance, packing and so on)', /(freight|insurance|commission|packing (cost|charges?)|charges)/i],
  ['9', 'Rebates, drawbacks and bounties, if any', /(rebate|drawback|bount)/i],
  ['10', 'Country of origin', /(country of origin|made in|origin\s*:)/i],
  ['11', 'Assists not included in the price, if any', /(assist|dies|molds|moulds|tools|engineering)/i],
];
const ONLY_IF = new Set(['6', '9', '11']);

const fitsLine = (re, line, id) => re.test(line) && (id !== '5' || findMoney(line).length > 0 || /\d/.test(line));

export function checkCommercialInvoice(text, claims = []) {
  const body = String(text || '').trim();
  const source = rule('invoiceContents');
  if (!body || body.length > MAX_TEXT) return { ok: false, headline: `Cannot check: paste the commercial invoice (up to ${MAX_TEXT} characters).` };
  if (!source) return { ok: false, headline: 'Cannot check: the saved rule text is missing.' };
  const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rejected = [];
  const offered = {};
  for (const claim of Array.isArray(claims) ? claims : []) {
    const item = CI_ITEMS.find((i) => i[0] === String(claim?.item));
    const why = !item ? 'There is no such item.'
      : !quoteInText(body, claim.quote) ? 'The quote is not in the invoice text.'
        : !valueInQuote(claim.value, claim.quote) ? 'The value does not appear in the quote.'
          : !fitsLine(item[2], String(claim.quote), item[0]) ? 'The quote does not fit this item.' : null;
    if (why) rejected.push({ item: claim?.item ?? '?', quote: String(claim?.quote ?? ''), why });
    else offered[item[0]] = String(claim.quote);
  }
  const items = CI_ITEMS.map(([id, name, re]) => {
    const quote = lines.find((l) => fitsLine(re, l, id)) || offered[id] || null;
    const status = quote ? 'Found' : ONLY_IF.has(id) ? 'Needs your eyes' : 'Not found';
    return { item: id, rule: `19 CFR 141.86(a)(${id})`, name, status, quote };
  });
  const missing = items.filter((i) => i.status === 'Not found');
  return {
    ok: true,
    headline: missing.length ? `${missing.length} item${missing.length === 1 ? '' : 's'} not found` : 'Every required line was found',
    items,
    missing: missing.map((i) => `${i.name} (${i.rule})`),
    rejected,
    link: source.url,
    ruleQuote: source.quote,
    note: 'A found line shows the item is mentioned, not that it is complete. Items only needed in some cases are marked for your eyes. The invoice must also be in English or carry an accurate translation, 19 CFR 141.86(d).',
  };
}
