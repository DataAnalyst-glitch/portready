// Documents, free time, truck ranking and the Today summary.
import { CANNOT, addDays, diffDays, isDate, money, plural } from './core.js';

// Only ISF is set by regulation (19 CFR 149.2). The other due dates are working targets.
export const DOCUMENTS = [
  { key: 'commercialInvoice', name: 'Commercial invoice', base: 'loadingDate', offset: -2 },
  { key: 'packingList', name: 'Packing list', base: 'loadingDate', offset: -2 },
  { key: 'billOfLading', name: 'Bill of lading', base: 'loadingDate', offset: 3 },
  { key: 'isf', name: 'ISF', base: 'loadingDate', offset: -1 },
  { key: 'arrivalNotice', name: 'Arrival notice', base: 'eta', offset: -5 },
  { key: 'customsEntry', name: 'Customs entry', base: 'eta', offset: -3 },
  { key: 'customsRelease', name: 'Customs release', base: 'eta', offset: 0 },
  { key: 'deliveryOrder', name: 'Delivery order', base: 'eta', offset: 0 },
];

export function documentStatus(record, today) {
  return DOCUMENTS.map((doc) => {
    const base = record[doc.base];
    const due = isDate(base) ? addDays(base, doc.offset) : null;
    let status;
    if (record.docsDone?.[doc.key]) status = 'Done';
    else if (record.hold && (doc.key === 'customsRelease' || doc.key === 'deliveryOrder')) status = 'On hold';
    else if (!due) status = CANNOT;
    else if (today > due) status = 'Overdue';
    else if (diffDays(today, due) <= 2) status = 'Due soon';
    else status = 'On track';
    return { key: doc.key, name: doc.name, due, status };
  });
}

function validTiers(tiers) {
  if (!Array.isArray(tiers) || !tiers.length) return false;
  let next = 1;
  for (let i = 0; i < tiers.length; i += 1) {
    const t = tiers[i];
    if (t.from !== next || !Number.isInteger(t.rate) || t.rate < 0) return false;
    if (t.to === null || t.to === undefined) return i === tiers.length - 1;
    if (!Number.isInteger(t.to) || t.to < t.from) return false;
    next = t.to + 1;
  }
  return true;
}

export const rateForDay = (tiers, n) => {
  const tier = tiers.find((t) => n >= t.from && (t.to === null || t.to === undefined || n <= t.to));
  return tier ? tier.rate : null;
};

/** Day 1 is the free-time start date. LFD = start + freeDays - 1. Charges run from LFD + 1 through pickup. */
export function freeTime({ freeStart, freeDays, tiers, pickup, dayType = 'calendar' }) {
  const bad = (reason) => ({ ok: false, reason, lfd: null, total: null, days: [], sentence: `Cannot check: ${reason}` });
  if (dayType !== 'calendar') return bad('the tariff counts working days.');
  if (!isDate(freeStart)) return bad('the free time start date is not known.');
  if (!Number.isInteger(freeDays) || freeDays < 0 || freeDays > 365) return bad('the number of free days is not known.');
  const lfd = addDays(freeStart, freeDays - 1);
  if (!isDate(pickup)) return { ...bad('the pickup date is not set.'), lfd };
  const count = Math.max(0, diffDays(lfd, pickup));
  const early = pickup < freeStart;
  if (count === 0 || early) {
    const sentence = early
      ? 'Collected before free time starts: no chargeable days.'
      : `No chargeable days. Collected within ${plural(freeDays, 'free day')}.`;
    return { ok: true, lfd, total: 0, days: [], sentence };
  }
  if (!validTiers(tiers)) return { ...bad('the daily rates are not known.'), lfd };
  const days = [];
  for (let n = 1; n <= count; n += 1) {
    const rate = rateForDay(tiers, n);
    if (rate === null) return { ...bad(`no rate is given for chargeable day ${n}.`), lfd };
    days.push({ n, date: addDays(lfd, n), rate });
  }
  const total = days.reduce((sum, d) => sum + d.rate, 0);
  const groups = [];
  for (const d of days) {
    const last = groups[groups.length - 1];
    if (last && last.rate === d.rate) last.count += 1;
    else groups.push({ rate: d.rate, count: 1 });
  }
  const sentence = `${plural(count, 'chargeable day')} after ${plural(freeDays, 'free day')}: ${groups
    .map((g) => `${g.count} at ${money(g.rate)}`)
    .join(', ')}.`;
  return { ok: true, lfd, total, days, sentence };
}

export const costAt = (record, pickup) => freeTime({ ...record, pickup });

export const atTerminal = (r, today) => !r.pickedUp && isDate(r.availableDate || r.freeStart) && (r.availableDate || r.freeStart) <= today;

export function lfdOf(r) {
  return isDate(r.freeStart) && Number.isInteger(r.freeDays) && (r.dayType || 'calendar') === 'calendar'
    ? addDays(r.freeStart, r.freeDays - 1)
    : null;
}

/** Cost as of today, or as of the pickup date once collected. */
export function costToDate(r, today) {
  if (r.pickedUp) return costAt(r, r.pickedUp).total;
  if (!atTerminal(r, today)) return 0;
  return costAt(r, today).total;
}

export function truckPlan(containers, trucks, today) {
  if (!Number.isInteger(trucks) || trucks < 0) return { ok: false, reason: 'Give the number of trucks as a whole number.', collect: [], later: [], held: [], unknown: [] };
  const ready = [];
  const held = [];
  const unknown = [];
  for (const c of containers) {
    if (!atTerminal(c, today)) continue;
    const base = { key: c.key, container: c.container, lfd: lfdOf(c) };
    if (c.hold || !c.released) {
      held.push({ ...base, reason: c.hold || 'Customs release not received', costToDate: costAt(c, today).total });
      continue;
    }
    const now = costAt(c, today);
    const next = costAt(c, addDays(today, 1));
    if (!now.ok || !next.ok) {
      unknown.push({ ...base, reason: (now.ok ? next : now).sentence });
      continue;
    }
    const saves = next.total - now.total;
    const reason = saves
      ? `Collecting today instead of tomorrow avoids ${money(saves)}.`
      : `No extra charge until after the Last Free Day.`;
    ready.push({ ...base, costToday: now.total, costTomorrow: next.total, saves, reason });
  }
  ready.sort((a, b) => b.saves - a.saves || a.lfd.localeCompare(b.lfd) || String(a.container).localeCompare(String(b.container)));
  return { ok: true, collect: ready.slice(0, trucks), later: ready.slice(trucks), held, unknown };
}

/** The current stage is the last one actually reached; later stages are not started. */
export function stages(r, today) {
  const gateOut = !!r.pickedUp;
  const discharged = gateOut || atTerminal(r, today);
  const loaded = discharged || (isDate(r.loadingDate) && r.loadingDate <= today);
  const flags = [
    ['Loaded', loaded],
    ['Sailed', discharged || (loaded && r.loadingDate < today)],
    ['Discharged', discharged],
    ['Customs released', gateOut || (discharged && !!r.released)],
    ['Gate-out', gateOut],
    ['Empty returned', gateOut && !!r.emptyReturned],
  ];
  const current = flags.map(([, done]) => done).lastIndexOf(true);
  return flags.map(([label, done], i) => ({ label, done, current: i === current }));
}

export function nextStep(r, today) {
  const docs = documentStatus(r, today);
  const overdue = docs.find((d) => d.status === 'Overdue');
  if (overdue) return { text: `${overdue.name} is overdue`, date: overdue.due };
  if (r.invoiceFlag) return { text: 'Question the invoice', date: r.invoiceFlag.askBy };
  if (r.hold && !r.pickedUp) return { text: 'Clear the customs hold', date: lfdOf(r) };
  if (atTerminal(r, today)) return { text: r.released ? 'Collect the container' : 'Get customs release', date: lfdOf(r) };
  if (r.pickedUp) return r.emptyReturned ? { text: 'Nothing to do', date: null } : { text: 'Return the empty', date: null };
  const due = docs.filter((d) => d.status !== 'Done' && d.due).sort((a, b) => a.due.localeCompare(b.due))[0];
  return due ? { text: `Get ${due.name.toLowerCase()}`, date: due.due } : { text: 'Wait for arrival', date: r.eta };
}

/** Records may carry invoiceFlag {askBy} when the saved invoice needs a question. */
export function summarise(records, today) {
  const rows = records.map((r) => {
    const docs = documentStatus(r, today);
    const lfd = lfdOf(r);
    const cost = costToDate(r, today);
    const stageList = stages(r, today);
    const reached = stageList.filter((s) => s.done);
    const overdue = docs.filter((d) => d.status === 'Overdue').length;
    const soonLfd = !r.pickedUp && lfd && diffDays(today, lfd) >= 0 && diffDays(today, lfd) <= 1;
    const accruing = !r.pickedUp && atTerminal(r, today) && lfd && today > lfd;
    let rank = 6;
    if (accruing) rank = 0;
    else if (overdue) rank = 1;
    else if (soonLfd) rank = 2;
    else if (r.invoiceFlag) rank = 3;
    else if (docs.some((d) => d.status === 'Due soon')) rank = 4;
    else if (!r.pickedUp) rank = 5;
    return {
      key: r.key,
      shipment: `${r.sample ? 'SAMPLE ' : ''}${r.container || r.bl || r.key}`,
      stage: reached.length ? reached[reached.length - 1].label : 'Booked',
      next: nextStep(r, today),
      cost,
      costNote: r.hold && !r.pickedUp ? `${r.hold}, cannot be collected` : null,
      overdue,
      soonLfd: !!soonLfd,
      invoice: !!r.invoiceFlag,
      rank,
    };
  });
  rows.sort((a, b) => a.rank - b.rank || (b.cost || 0) - (a.cost || 0) || a.shipment.localeCompare(b.shipment));
  return {
    documentsOverdue: rows.reduce((n, r) => n + r.overdue, 0),
    lfdSoon: rows.filter((r) => r.soonLfd).length,
    invoicesToQuestion: rows.filter((r) => r.invoice).length,
    rows,
  };
}
