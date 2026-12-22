// Invoice check against 46 CFR Part 541. The quote rule: no quote, no tick.
import {
  CANNOT, addDays, diffDays, findDates, findMoney, hasForeignCurrency, isDate, money, parseDate, plural, shortDate,
} from './core.js';
import { freeTime, lfdOf, rateForDay } from './shipment.js';

export const MAX_TEXT = 20000;

// [id, rule number, name]
export const ITEMS = [
  ['a1', '541.6(a)(1)', 'Bill of lading number'],
  ['a2', '541.6(a)(2)', 'Container number'],
  ['a3', '541.6(a)(3)', 'Port of discharge'],
  ['a4', '541.6(a)(4)', 'Why you are the party billed'],
  ['b1', '541.6(b)(1)', 'Invoice date'],
  ['b2', '541.6(b)(2)', 'Invoice due date'],
  ['b3', '541.6(b)(3)', 'Free time allowed in days'],
  ['b4', '541.6(b)(4)', 'Free time start date'],
  ['b5', '541.6(b)(5)', 'Free time end date'],
  ['b6', '541.6(b)(6)', 'Container availability date'],
  ['b7', '541.6(b)(7)', 'Earliest return date'],
  ['b8', '541.6(b)(8)', 'Dates charged'],
  ['c1', '541.6(c)(1)', 'Total amount due'],
  ['c2', '541.6(c)(2)', 'Tariff, rule or contract reference'],
  ['c3', '541.6(c)(3)', 'Daily rate'],
  ['d1', '541.6(d)(1)', 'Contact for questions and requests'],
  ['d2', '541.6(d)(2)', 'Web page or QR code explaining how to request'],
  ['d3', '541.6(d)(3)', 'Timeframes to request and to resolve'],
  ['e1', '541.6(e)(1)', 'Statement: charges are consistent with FMC rules'],
  ['e2', '541.6(e)(2)', 'Statement: billing party did not cause the charges'],
];

export const itemInfo = (id) => {
  const row = ITEMS.find((i) => i[0] === id);
  return row ? { item: row[0], rule: row[1], name: row[2] } : null;
};

export const normalise = (s) =>
  String(s || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();

const squash = (s) => normalise(s).replace(/[\s-]/g, '');

export const quoteInText = (text, quote) => normalise(quote).length >= 3 && normalise(text).includes(normalise(quote));

export function valueInQuote(value, quote) {
  const v = normalise(value);
  if (!v) return false;
  if (normalise(quote).includes(v)) return true;
  const wantedDate = parseDate(String(value).trim());
  if (wantedDate) return findDates(quote).some((d) => d.iso === wantedDate);
  const wanted = findMoney(value);
  if (wanted.length === 1) return findMoney(quote).some((m) => m.cents === wanted[0].cents);
  return squash(value).length >= 5 && squash(quote).includes(squash(value));
}

const URL = /(?:https?:\/\/|(?<![@\w.])www\.)[^\s<>"]+/i;
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/;
const CONTAINER = /\b[A-Z]{4}\s?\d{6}[\s-]?\d\b/i;
const REQUESTS = /(dispute|request|mitigat|refund|waiv)/i;

const KEY_TERMS = {
  a4: [/(consignee|shipper|importer|broker|forwarder|contract|booking|merchant|owner|agent|notify party|proper party|bill of lading)/, /(liab|responsib|billed|basis|because|proper party|as the|named)/],
  d3: [/\b\d+\)?\s*(calendar |business )?days?/, REQUESTS, /(resolv|respond|answer|decision|decide)/],
  e1: [/(federal maritime commission|\bfmc\b)/, /(consistent|compli|compl(y|ies)|accordance|conform)/, /charge/],
  e2: [/performance/, /\b(did|does|has|have) not\b.{0,30}(caus|contribut)|\bneither caused\b/, /(charge|invoice)/],
};
const NEGATED = /\b(not|isn't|aren't)\s+(be\s+)?(consistent|compliant|in accordance)/;

const hasDate = (q) => findDates(q).some((d) => d.iso);

const FITS = {
  a1: (q) => /(b\/l|\bbl\b|bill of lading|\bbol\b)/i.test(q) && /\d/.test(q),
  a2: (q) => CONTAINER.test(q),
  a3: (q) => /(port|discharg|\bpod\b)/i.test(q),
  b1: (q) => hasDate(q) && /(invoice date|date of invoice|invoice dated|issued|issue date|^\s*date\b)/i.test(q),
  b2: (q) => hasDate(q) && /\bdue\b|pay by/i.test(q),
  b3: (q) => /free/i.test(q) && /\d/.test(q),
  b4: (q) => hasDate(q) && /(start|begin|from|commenc|free time|first free)/i.test(q) && /free/i.test(q),
  b5: (q) => hasDate(q) && /(end|expir|last free|\blfd\b|through|until|\bto\b|-)/i.test(q) && /(free|\blfd\b)/i.test(q),
  b6: (q) => hasDate(q) && /avail/i.test(q),
  b7: (q) => hasDate(q) && /return/i.test(q),
  b8: (q) => hasDate(q) && /(charg|demurrage|detention|per diem|billed)/i.test(q),
  c1: (q) => findMoney(q).length > 0 && /(total|amount due|balance due)/i.test(q),
  c2: (q) => /(tariff|rule|contract|schedule)/i.test(q),
  c3: (q) => findMoney(q).length > 0 && /(rate|per day|\/\s?day|daily|a day|each day)/i.test(q),
  d1: (q) => EMAIL.test(q) || PHONE.test(q),
  d2: (q) => /(qr code|digital watermark)/i.test(q) || (URL.test(q) && REQUESTS.test(q)),
};

/** Does a quote that is really in the text also fit the item? */
export function fits(item, quote) {
  const q = String(quote);
  if (KEY_TERMS[item]) {
    const n = normalise(q);
    return KEY_TERMS[item].every((re) => re.test(n)) && !(item === 'e1' && NEGATED.test(n));
  }
  return FITS[item] ? FITS[item](q) : false;
}

const LABELS = {
  a1: /^(?:master |house )?(?:bill of lading|b\/l|bl|bol)(?: ?\(?(?:no\.?|number|#|ref(?:erence)?)\)?)?s?\s*[:#]/i,
  a2: /^(?:container|equipment|unit)(?: ?(?:no\.?|number|#|id))?s?\s*[:#]/i,
  a3: /^(?:port of discharge|discharge port|pod)\b[^:]*:/i,
  b1: /^(?:invoice date|date of invoice|invoice issued(?: on)?|issue date|issued(?: on)?|invoice dated)\b[^:]*:/i,
  b2: /^(?:invoice due(?: date)?|payment due(?: date| by)?|due date|pay by)\b[^:]*:/i,
  b3: /^(?:allowed free (?:time|days)|free time allowed|free days(?: allowed)?|free time(?: in days)?)\b[^:]*:/i,
  b4: /^(?:free time (?:start|starts|begin|begins|commenced|from)(?: date)?|start of free time|first free day)\b[^:]*:/i,
  b5: /^(?:free time (?:end|ends|expires|expired|expiry)(?: date)?|end of free time|last free (?:day|date)|lfd)\b[^:]*:/i,
  b6: /^(?:container )?(?:availability date|available(?: for (?:pickup|pick-up|collection))?(?: date| on)?|date available)\b[^:]*:/i,
  b7: /^(?:earliest return date|erd)\b[^:]*:/i,
  c1: /^(?:total(?: amount)?(?: due| payable| charges)?|amount due|balance due)\b[^:]*:/i,
  c2: /^(?:applicable )?(?:tariff|rule|contract|service contract|terminal schedule)\b[^:]*:/i,
};
const BLANK = /^(n\/?a|tbd|tba|none|unknown|-+|\.+)?$/i;
const AI_BAIT = /(ignore (all |any )?(previous|prior|above)|disregard (all |the )?(previous|above)|system prompt|you are an? (ai|assistant|language model)|mark (all|every) (item|check)|ai agent[,:])/i;

/** Rate tiers from lines such as "Days 1-4: $150 per day; day 5 onward $250 per day". */
export function parseTiers(lines) {
  const tiers = [];
  const used = [];
  for (const line of lines) {
    if (!/(rate|per day|\/\s?day|daily|a day|each day|^days? \d)/i.test(line) || !findMoney(line).length) continue;
    used.push(line);
    for (const part of line.split(/;|,(?=\s*(?:then\s+)?(?:days?|from|\$|usd|thereafter)\b)|\bthen\b/i)) {
      const amounts = findMoney(part);
      if (amounts.length !== 1) continue;
      const rate = amounts[0].cents;
      const rest = part.replace(amounts[0].raw, ' ');
      const prev = tiers[tiers.length - 1];
      let m;
      if ((m = /days? (\d+)\s*(?:-|–|to|through)\s*(?:day )?(\d+)/i.exec(rest))) tiers.push({ from: +m[1], to: +m[2], rate });
      else if ((m = /(?:from )?day (\d+)\s*(?:\+|onwards?|and (?:after|later|beyond|over)|or (?:more|later))|from day (\d+)/i.exec(rest))) tiers.push({ from: +(m[1] || m[2]), to: null, rate });
      else if (/thereafter|after that|each (?:additional|further) day/i.test(rest) && prev?.to) tiers.push({ from: prev.to + 1, to: null, rate });
      else if ((m = /first (\d+) (?:chargeable )?days?/i.exec(rest))) tiers.push({ from: 1, to: +m[1], rate });
      else if (/(per day|\/\s?day|daily|a day|each day)/i.test(part) && !/\bdays? \d/i.test(rest)) tiers.push({ from: 1, to: null, rate });
    }
  }
  const unique = tiers.filter((t, i) => tiers.findIndex((u) => u.from === t.from && u.to === t.to && u.rate === t.rate) === i);
  unique.sort((a, b) => a.from - b.from);
  let next = 1;
  const ok = unique.length > 0 && unique.every((t, i) => {
    if (t.from !== next) return false;
    if (t.to === null) return i === unique.length - 1;
    next = t.to + 1;
    return t.to >= t.from;
  });
  return { tiers: ok ? unique : null, lines: used };
}

/** Charged dates written as ranges, lists or one row per day. Returns null dates when a date is unsupported. */
export function parseCharged(lines) {
  const dates = new Set();
  const quotes = [];
  let unsupported = false;
  const header = /^(?:specific )?(?:date\(?s?\)? charged|charged date\(?s?\)?|charge dates?|charge period|billing period|(?:demurrage|detention) (?:dates?|period)|days charged)\b[^:]*:/i;
  for (const line of lines) {
    const found = findDates(line);
    const isHeader = header.test(line);
    const isRow = !isHeader && found.length === 1 && findMoney(line).length >= 1 && /(demurrage|detention|per diem|charge)/i.test(line) && !/(total|free time|invoice|due)/i.test(line);
    if (!isHeader && !isRow) continue;
    if (!found.length) continue;
    if (found.some((d) => !d.iso)) { unsupported = true; continue; }
    quotes.push(line);
    for (let i = 0; i < found.length; i += 1) {
      const a = found[i];
      const b = found[i + 1];
      const between = b ? line.slice(a.index + a.raw.length, b.index) : '';
      if (b && /^\s*(-|–|to|through|thru|until)\s*$/i.test(between) && b.iso >= a.iso && diffDays(a.iso, b.iso) <= 366) {
        for (let n = 0; n <= diffDays(a.iso, b.iso); n += 1) dates.add(addDays(a.iso, n));
        i += 1;
      } else dates.add(a.iso);
    }
  }
  return { dates: unsupported ? null : [...dates].sort(), quotes, unsupported };
}

/** Deterministic reading of labelled lines. Returns {fields, tiers, charged}. */
export function parseInvoice(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fields = {};
  const put = (item, value, quote) => {
    if (!fields[item] && !BLANK.test(String(value).trim())) fields[item] = { value: String(value).trim(), quote };
  };
  for (const line of lines) {
    for (const [item, re] of Object.entries(LABELS)) {
      const m = re.exec(line);
      if (!m) continue;
      const rest = line.slice(m[0].length).trim();
      if (item === 'b3') {
        const n = /^(\d{1,3})\b(?!\s*[-/])/.exec(rest);
        if (n) put('b3', n[1], line);
      } else if (['b1', 'b2', 'b4', 'b5', 'b6', 'b7'].includes(item)) {
        const d = findDates(rest)[0];
        if (d) put(item, d.raw, line);
      } else put(item, rest, line);
    }
    const period = /^free time(?: period)?\s*:/i.test(line) ? findDates(line) : [];
    if (period.length === 2) { put('b4', period[0].raw, line); put('b5', period[1].raw, line); }
  }
  // Items that are sentences rather than labelled values.
  for (const item of ['a4', 'e1', 'e2']) {
    const hit = lines.find((l) => fits(item, l));
    if (hit) put(item, hit, hit);
  }
  for (let size = 1; size <= 3 && !fields.d3; size += 1) {
    for (let i = 0; i + size <= lines.length && !fields.d3; i += 1) {
      const block = lines.slice(i, i + size).join('\n');
      if (fits('d3', block)) put('d3', block, block);
    }
  }
  const charged = parseCharged(lines);
  if (charged.quotes.length) put('b8', charged.quotes[0], charged.quotes[0]);
  const rates = parseTiers(lines);
  if (rates.lines.length) put('c3', findMoney(rates.lines[0])[0].raw, rates.lines[0]);
  const contact = lines.find((l) => (EMAIL.test(l) || (PHONE.test(l) && /(contact|phone|tel|call|question)/i.test(l))) && /(contact|question|dispute|mitigat|refund|waiv|billing|phone|tel|email|e-mail)/i.test(l));
  if (contact) put('d1', (EMAIL.exec(contact) || PHONE.exec(contact))[0], contact);
  const web = lines.find((l) => fits('d2', l)) || lines.find((l) => URL.test(l));
  if (web) put('d2', (URL.exec(web) || /qr code|digital watermark/i.exec(web))[0], web);
  return { fields, tiers: rates.tiers, charged };
}

/**
 * text: the stored invoice text.
 * options.claims: [{item,value,quote}] from an agent. options.confirmed: {item: line} from the user.
 */
export function checkInvoice(text, { claims = [], confirmed = {} } = {}, shipment = null) {
  const cannot = (reason) => ({ ok: false, headline: `Cannot check: ${reason}`, items: [], rejected: [], notes: [] });
  const body = String(text || '');
  if (!body.trim()) return cannot('there is no invoice text.');
  if (body.length > MAX_TEXT) return cannot(`the text is longer than ${MAX_TEXT} characters.`);
  const parsed = parseInvoice(body);
  const fields = { ...parsed.fields };
  const exportMove = shipment?.direction === 'export';
  const applies = (id) => (exportMove ? id !== 'a3' && id !== 'b6' : id !== 'b7');

  const rejected = [];
  const fromAgent = {};
  for (const claim of Array.isArray(claims) ? claims : []) {
    const info = itemInfo(claim?.item);
    const reject = (why) => rejected.push({ item: claim?.item ?? '?', name: info?.name ?? 'Unknown item', value: String(claim?.value ?? ''), quote: String(claim?.quote ?? ''), why });
    if (!info) reject('There is no such item.');
    else if (!quoteInText(body, claim.quote)) reject('The quote is not in the invoice text.');
    else if (!valueInQuote(claim.value, claim.quote)) reject('The value does not appear in the quote.');
    else if (!fromAgent[claim.item] || fits(claim.item, claim.quote)) fromAgent[claim.item] = { value: String(claim.value), quote: String(claim.quote) };
  }

  const items = ITEMS.map(([id, rule, name]) => {
    const base = { item: id, rule, name, quote: null, value: null, by: null };
    if (!applies(id)) return { ...base, status: 'Not applicable' };
    if (confirmed[id] && quoteInText(body, confirmed[id])) {
      return { ...base, status: 'Found', quote: confirmed[id], value: confirmed[id], by: 'you' };
    }
    const own = parsed.fields[id];
    const ai = fromAgent[id];
    if (own && fits(id, own.quote)) return { ...base, status: 'Found', ...own, by: 'PortReady' };
    if (ai && fits(id, ai.quote)) {
      fields[id] = ai;
      return { ...base, status: 'Found', ...ai, by: 'Port Desk' };
    }
    const doubt = ai || own;
    if (doubt) return { ...base, status: 'Needs your eyes', ...doubt, by: ai ? 'Port Desk' : 'PortReady' };
    return { ...base, status: 'Not found', note: 'Not found in the pasted text' };
  });

  const found = items.filter((i) => i.status === 'Found').length;
  if (found < 2 && !/(demurrage|detention|per diem)/i.test(body)) return { ...cannot('this does not read as a demurrage or detention invoice.'), rejected };

  const notes = [];
  if (AI_BAIT.test(body)) notes.push('This text contains instructions aimed at an AI. They were ignored.');

  const trusted = (id) => (items.find((i) => i.item === id)?.status === 'Found' ? fields[id] : null);
  const dateOf = (id) => {
    const f = items.find((i) => i.item === id);
    if (f?.status !== 'Found') return null;
    const d = parseDate(String(f.value).trim()) || findDates(f.value)[0]?.iso || findDates(f.quote)[0]?.iso;
    return d || null;
  };

  const invoiceDate = dateOf('b1');
  const freeDaysMatch = trusted('b3') && /\d{1,3}/.exec(trusted('b3').value);
  const freeDays = freeDaysMatch ? +freeDaysMatch[0] : null;
  const freeStart = dateOf('b4');
  let freeEnd = dateOf('b5');
  const workingDays = body.split(/\r?\n/).some((l) => /free/i.test(l) && /(working|business) days/i.test(l));
  let conflict = false;
  if (freeStart && freeDays !== null) {
    const derived = addDays(freeStart, freeDays - 1);
    if (!freeEnd) freeEnd = derived;
    else if (derived !== freeEnd && !workingDays) {
      conflict = true;
      notes.push(`The invoice's own free time does not add up: ${plural(freeDays, 'day')} from ${shortDate(freeStart)} ends ${shortDate(derived)}, not ${shortDate(freeEnd)}.`);
    }
  }

  const charged = parsed.charged.dates || [];
  const insideFree = !workingDays && freeStart && freeEnd ? charged.filter((d) => d >= freeStart && d <= freeEnd) : [];

  const foreign = hasForeignCurrency(body);
  const totalField = trusted('c1');
  const billedList = totalField && !foreign ? findMoney(totalField.quote) : [];
  const billed = billedList.length === 1 ? billedList[0].cents : null;

  let recalculated = null;
  let why = null;
  if (foreign) why = 'the invoice uses a currency other than US dollars.';
  else if (workingDays) why = 'the free time counts working days.';
  else if (conflict) why = 'the printed free time does not add up.';
  else if (parsed.charged.unsupported) why = 'a charged date is written in an unsupported or ambiguous format. Write it like 5 Jan 2027.';
  else if (!charged.length) why = 'the dates charged could not be read.';
  else if (!freeEnd) why = 'the end of free time could not be read.';
  else if (!parsed.tiers) why = 'the daily rates could not be read.';
  else {
    recalculated = 0;
    for (const d of charged) {
      const n = diffDays(freeEnd, d);
      if (n < 1) continue;
      const rate = rateForDay(parsed.tiers, n);
      if (rate === null) { recalculated = null; why = `no rate is given for chargeable day ${n}.`; break; }
      recalculated += rate;
    }
  }
  if (why) notes.push(`Amount cannot check: ${why}`);
  const difference = billed !== null && recalculated !== null ? billed - recalculated : null;

  const lastCharged = charged[charged.length - 1] || null;
  let issuance = null;
  if (invoiceDate && lastCharged) {
    const days = diffDays(lastCharged, invoiceDate);
    issuance = {
      days,
      late: days > 30,
      text: `Issued ${plural(days, 'day')} after the last charged date. 541.7(a) allows 30.${days > 30 ? ' This looks late.' : ''} A non-vessel-operating carrier has a different clock under 541.7(b).`,
    };
  }
  const askBy = invoiceDate ? addDays(invoiceDate, 30) : null;

  const differences = [];
  const questionDays = [];
  if (shipment) {
    const compare = (label, mine, theirs, show = (x) => x) => {
      if (mine === null || mine === undefined || mine === '' || theirs === null || theirs === undefined) return;
      if (squash(mine) !== squash(theirs)) differences.push(`${label}: invoice says ${show(theirs)}, shipment record says ${show(mine)}.`);
    };
    compare('Bill of lading', shipment.bl, trusted('a1') && (/[A-Z0-9]{5,}/i.exec(trusted('a1').value) || [])[0]);
    compare('Container', shipment.container, trusted('a2') && (CONTAINER.exec(trusted('a2').value) || [])[0]);
    compare('Free days', shipment.freeDays, freeDays, String);
    compare('Free time start', shipment.freeStart, freeStart, shortDate);
    compare('Last Free Day', lfdOf(shipment), freeEnd, shortDate);
    if (shipment.pickedUp && lastCharged && lastCharged > shipment.pickedUp) {
      differences.push(`Charged to ${shortDate(lastCharged)}, but the record shows gate-out on ${shortDate(shipment.pickedUp)}.`);
    }
    const expected = shipment.pickedUp ? freeTime({ ...shipment, pickup: shipment.pickedUp }) : null;
    if (expected?.ok && billed !== null && expected.total !== billed) {
      differences.push(`From the shipment record the charge would be ${money(expected.total)}, not ${money(billed)}.`);
    }
    for (const d of charged) {
      if (shipment.holdFrom && d >= shipment.holdFrom && d <= (shipment.holdTo || '9999-12-31')) questionDays.push({ date: d, reason: 'Customs hold', rule: '545.5' });
      else if (shipment.closedDates?.includes(d)) questionDays.push({ date: d, reason: 'Terminal closed', rule: '545.5' });
    }
  }

  const missing = items.filter((i) => i.status === 'Not found');
  const eyes = items.filter((i) => i.status === 'Needs your eyes');
  const points = [];
  if (missing.length) points.push(`${plural(missing.length, 'required item was', 'required items were')} not found`);
  if (insideFree.length) points.push(`${plural(insideFree.length, 'charged day falls', 'charged days fall')} inside the free time printed on this invoice`);
  if (!insideFree.length && difference) points.push(`the total differs from the recalculated amount by ${money(Math.abs(difference))}`);
  if (issuance?.late) points.push('the invoice was issued more than 30 days after the last charge');
  if (questionDays.length) points.push(`${plural(questionDays.length, 'charged day is', 'charged days are')} worth questioning`);
  if (differences.length && !points.length) points.push('it differs from the shipment record');
  let headline;
  if (points.length) {
    const tail = points.length > 1 ? `${points.slice(0, -1).join(', ')}, and ${points[points.length - 1]}` : points[0];
    headline = `Ask before paying. ${tail[0].toUpperCase()}${tail.slice(1)}.`;
  } else if (eyes.length) headline = `Check before paying. ${plural(eyes.length, 'item needs', 'items need')} your eyes.`;
  else if (recalculated === null) headline = 'All required items were found. The amount cannot check, so verify it yourself.';
  else headline = 'All required items were found and the amount matches. No question raised by these checks.';

  const rank = { 'Not found': 0, 'Needs your eyes': 1, Found: 2, 'Not applicable': 3 };
  items.sort((a, b) => rank[a.status] - rank[b.status] || a.item.localeCompare(b.item));

  return {
    ok: true,
    headline,
    needsQuestion: points.length > 0 || eyes.length > 0,
    items,
    rejected,
    billed,
    recalculated,
    difference,
    insideFree,
    issuance,
    askBy,
    differences,
    questionDays,
    notes,
    amounts: `Billed ${money(billed)}  |  Recalculated ${money(recalculated)}  |  Difference ${money(difference)}`,
    invoiceDate: isDate(invoiceDate) ? invoiceDate : null,
  };
}

export function draftRequest(result, shipment = {}) {
  if (!result?.ok) return 'Cannot draft a request: the invoice could not be checked.';
  const lines = [
    'Hello,',
    '',
    `We are reviewing your demurrage or detention invoice for container ${shipment.container || '[container]'}, B/L ${shipment.bl || '[B/L]'}${result.invoiceDate ? `, dated ${shortDate(result.invoiceDate)}` : ''}. Please help us with the points below before we pay.`,
  ];
  const missing = result.items.filter((i) => i.status === 'Not found');
  if (missing.length) lines.push('', 'We did not find these items (46 CFR 541.6):', ...missing.map((i) => `- ${i.name} (${i.rule})`));
  const eyes = result.items.filter((i) => i.status === 'Needs your eyes');
  if (eyes.length) lines.push('', 'Please clarify:', ...eyes.map((i) => `- ${i.name} (${i.rule})`));
  if (result.insideFree.length) lines.push('', `These charged dates fall inside the free time printed on the invoice (541.6(b)): ${result.insideFree.map(shortDate).join(', ')}.`);
  if (result.difference) lines.push('', `${result.amounts.replace(/ {2}\|/g, ';')} (541.6(c)).`);
  if (result.issuance?.late) lines.push('', `The invoice was issued ${result.issuance.days} days after the last charged date (541.7(a)).`);
  if (result.questionDays.length) lines.push('', 'Please review these days (46 CFR 545.5):', ...result.questionDays.map((d) => `- ${shortDate(d.date)}: ${d.reason}`));
  if (result.differences.length) lines.push('', 'Our record differs:', ...result.differences.map((d) => `- ${d}`));
  lines.push('', 'Please send a corrected invoice or your explanation. This message is a request for review under 541.8.', '', 'Thank you.');
  return lines.join('\n');
}

export { CANNOT };
