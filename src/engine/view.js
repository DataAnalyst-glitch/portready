// What the screens and the agent show. Pure: built only from stored values and existing engine results.
import { addDays, diffDays, isDate, money, plural, shortDate, tableMoney } from './core.js';
import { atTerminal, costAt, costToDate, documentStatus, lfdOf, truckPlan } from './shipment.js';
import { checkInvoice } from './invoice.js';

export const dateOrNull = (iso) => (isDate(iso) ? shortDate(iso) : null);
export const label = (r) => `${r.sample ? 'SAMPLE ' : ''}${r.container || r.bl || r.key}`;
export const vesselLine = (r) => [r.vessel, r.voyage].filter(Boolean).join(' / ') || 'Not recorded';

export const openPapers = (r, today) =>
  documentStatus(r, today).filter((d) => d.status !== 'Done').sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));

/** Words and colour for the Last Free Day. */
export function lfdStatus(r, today) {
  const lfd = lfdOf(r);
  if (!lfd) return { text: 'Cannot check', tone: 'default' };
  const past = diffDays(lfd, today);
  if (past > 0) return { text: `${plural(past, 'day')} past LFD`, tone: 'removed' };
  if (past === 0) return { text: 'LFD today', tone: 'moved' };
  return { text: `${plural(1 - past, 'free day')} left`, tone: 'success' };
}

/** "4 days at $150, 1 day at $250" */
export function breakdown(cost) {
  if (!cost.ok) return cost.sentence;
  if (!cost.days.length) return 'No chargeable days.';
  const groups = [];
  for (const d of cost.days) {
    const last = groups[groups.length - 1];
    if (last && last.rate === d.rate) last.count += 1;
    else groups.push({ rate: d.rate, count: 1 });
  }
  return groups.map((g) => `${plural(g.count, 'day')} at ${money(g.rate)}`).join(', ');
}

export function statusSentence(r, today) {
  if (r.pickedUp) {
    const empty = r.emptyReturned ? `Empty returned ${shortDate(r.emptyReturned)}.` : 'Empty not returned.';
    return `Collected ${shortDate(r.pickedUp)}. ${empty}${r.invoiceFlag ? ' Check the invoice before paying.' : ''}`;
  }
  if (atTerminal(r, today)) {
    const now = costAt(r, today);
    const soFar = now.ok ? `${money(now.total)} so far.` : now.sentence;
    if (r.hold) return `On customs hold. It cannot be collected. ${soFar}`;
    if (!r.released) return `Discharged, not released. It cannot be collected. ${soFar}`;
    const next = costAt(r, addDays(today, 1));
    if (!now.ok || !next.ok) return `Released. Demurrage: ${(now.ok ? next : now).sentence}`;
    const adds = `Waiting until tomorrow adds ${money(next.total - now.total)}.`;
    const past = diffDays(lfdOf(r), today);
    if (past > 0) return `In demurrage. ${plural(past, 'day')} past the Last Free Day. ${adds}`;
    if (past === 0) return `Released. The Last Free Day is today. ${adds}`;
    return `Released. ${lfdStatus(r, today).text}. The Last Free Day is ${shortDate(lfdOf(r))}.`;
  }
  if (r.eta && today > r.eta) return 'The ETA has passed. Record when the container was discharged.';
  const paper = openPapers(r, today).find((d) => d.due);
  const hold = r.hold ? ' Customs hold recorded.' : '';
  if (!paper) return `On the water.${hold}`;
  return paper.status === 'Overdue'
    ? `On the water. ${paper.name} was due ${shortDate(paper.due)}.${hold}`
    : `On the water. ${paper.name} is due ${shortDate(paper.due)}.${hold}`;
}

/** Each shipment lands in exactly one of: pickUp, hold, water, invoices, closed. */
export function sectionOf(r, today) {
  if (r.pickedUp) return r.invoiceFlag ? 'invoices' : 'closed';
  if (atTerminal(r, today)) return r.released && !r.hold ? 'pickUp' : 'hold';
  return 'water';
}

export function deskView(records, today, trucks) {
  const groups = { pickUp: [], hold: [], water: [], invoices: [], closed: [] };
  for (const r of records) groups[sectionOf(r, today)].push(r);

  const plan = truckPlan(groups.pickUp, trucks, today);
  // Ranking comes from the truck plan. With an unusable truck count, rank all and send none.
  const ranked = plan.ok ? plan : truckPlan(groups.pickUp, 0, today);
  const order = [...ranked.collect, ...ranked.later, ...ranked.unknown];
  const send = new Set(plan.ok ? plan.collect.map((c) => c.key) : []);
  const pickFmt = tableMoney(order.flatMap((c) => {
    const r = groups.pickUp.find((x) => x.key === c.key);
    return [costAt(r, today).total, costAt(r, addDays(today, 1)).total];
  }));
  const pickUp = order.map((c) => {
    const r = groups.pickUp.find((x) => x.key === c.key);
    const now = costAt(r, today);
    const next = costAt(r, addDays(today, 1));
    return { r, send: send.has(r.key), lfd: lfdOf(r), status: lfdStatus(r, today), today: now.ok ? pickFmt(now.total) : 'cannot check', tomorrow: next.ok ? pickFmt(next.total) : 'cannot check' };
  });

  const byLfd = (a, b) => String(lfdOf(a)).localeCompare(String(lfdOf(b)));
  const holdFmt = tableMoney(groups.hold.map((r) => costAt(r, today).total));
  const hold = groups.hold.sort(byLfd).map((r) => {
    const now = costAt(r, today);
    return { r, hold: r.hold || 'Customs release not received', lfd: lfdOf(r), status: lfdStatus(r, today), today: now.ok ? holdFmt(now.total) : 'cannot check', next: r.hold ? 'Clear the customs hold' : 'Get customs release' };
  });

  const water = groups.water
    .sort((a, b) => String(a.eta).localeCompare(String(b.eta)))
    .map((r) => ({ r, paper: openPapers(r, today).find((d) => d.due) || null }));

  const checked = groups.invoices.map((r) => ({ r, result: checkInvoice(r.invoiceText, { confirmed: r.invoiceConfirmed || {} }, r) }));
  const invoiceFmt = tableMoney(checked.flatMap(({ result }) => [result.billed, result.recalculated, result.difference]));
  const invoices = checked.map(({ r, result }) => ({ r, billed: invoiceFmt(result.billed), recalculated: invoiceFmt(result.recalculated), difference: invoiceFmt(result.difference), askBy: result.askBy }));

  const closed = groups.closed.map((r) => ({ r, note: r.emptyReturned ? 'empty returned' : 'collected, empty not returned' }));
  const running = records.filter((r) => !r.pickedUp).reduce((sum, r) => sum + (costToDate(r, today) || 0), 0);
  return { count: records.length, running: money(running), trucksError: plan.ok ? null : plan.reason, pickUp, hold, water, invoices, closed };
}
