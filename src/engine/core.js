// Date-only and money helpers. Anything unsupported returns null: the caller says "cannot check".

export const CANNOT = 'cannot check';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');

function build(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function isDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return !!m && build(+m[1], +m[2], +m[3]) === s;
}

export const dayNo = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400000);
export const addDays = (iso, n) => new Date((dayNo(iso) + n) * 86400000).toISOString().slice(0, 10);
export const diffDays = (from, to) => dayNo(to) - dayNo(from);

const DATE_PATTERN =
  '\\d{4}-\\d{2}-\\d{2}' +
  '|\\d{1,2}[ -](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[ ,-]*\\d{4}' +
  '|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.? \\d{1,2},? \\d{4}' +
  '|\\d{1,2}/\\d{1,2}/\\d{2,4}';

const month = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** One date string to ISO, or null when invalid or ambiguous. */
export function parseDate(raw) {
  const s = String(raw || '').trim();
  let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) return build(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})[ -]([a-z]{3,})[ ,-]*(\d{4})$/i.exec(s))) {
    return month(m[2]) ? build(+m[3], month(m[2]), +m[1]) : null;
  }
  if ((m = /^([a-z]{3,})\.? (\d{1,2}),? (\d{4})$/i.exec(s))) {
    return month(m[1]) ? build(+m[3], month(m[1]), +m[2]) : null;
  }
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) {
    const a = +m[1];
    const b = +m[2];
    // Month/day and day/month cannot be told apart when both are 12 or less.
    if (a <= 12 && b > 12) return build(+m[3], a, b);
    if (b <= 12 && a > 12) return build(+m[3], b, a);
    if (a === b) return build(+m[3], a, b);
    return null;
  }
  return null;
}

/** Every date-looking string in the text, with its ISO value (null = unsupported). */
export function findDates(text) {
  return [...String(text || '').matchAll(new RegExp(`(?<![\\d/])(?:${DATE_PATTERN})(?![\\d/])`, 'gi'))].map((m) => ({
    raw: m[0],
    iso: parseDate(m[0]),
    index: m.index,
  }));
}

const FOREIGN = /€|£|¥|₹|\b(EUR|GBP|CAD|AUD|INR|JPY|CNY|RMB|HKD|SGD|MXN|CHF)\b|\b(C|A|HK|S)\$/;
export const hasForeignCurrency = (s) => FOREIGN.test(String(s || ''));

const MONEY = /(?:US\$|\$|USD\s?)\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\d,])|(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(\.\d{2})?\s?USD\b/gi;

/** USD amounts in cents, in order of appearance. */
export function findMoney(text) {
  if (hasForeignCurrency(text)) return [];
  return [...String(text || '').matchAll(MONEY)].map((m) => ({
    cents: Math.round(parseFloat((m[1] || m[3]).replace(/,/g, '') + (m[2] || m[4] || '')) * 100),
    raw: m[0],
    index: m.index,
  }));
}

/** Formatter for the amounts of one table: if any has cents, all show two decimals. */
export const tableMoney = (list) => {
  const exact = list.some((c) => Number.isFinite(c) && c % 100 !== 0);
  return (cents) => money(cents, exact);
};

export function money(cents, exact = false) {
  if (cents === null || cents === undefined) return CANNOT;
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, ',');
  return `${sign}$${whole}${exact || abs % 100 ? `.${pad(abs % 100)}` : ''}`;
}

export const shortDate = (iso) =>
  isDate(iso) ? `${+iso.slice(8)} ${MONTHS[+iso.slice(5, 7) - 1].replace(/^./, (c) => c.toUpperCase())} ${iso.slice(0, 4)}` : 'Not known';

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
