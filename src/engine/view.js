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

// ---- the yard board and the work item panel ----

/** One block per day at the terminal: free days used, free days left, paid days. */
export function freeClock(r, today, max = 14) {
  const start = r.freeStart;
  const lfd = lfdOf(r);
  const end = r.pickedUp || today;
  if (!lfd || !isDate(start) || start > end) return null;
  const used = Math.min(r.freeDays, Math.max(0, diffDays(start, end) + 1));
  const paid = Math.max(0, diffDays(lfd, end));
  const all = [...Array(used).fill('used'), ...Array(r.freeDays - used).fill('left'), ...Array(paid).fill('paid')];
  const text = paid ? `${r.freeDays} free, ${paid} paid` : `${used} of ${r.freeDays} free days used`;
  return { blocks: all.slice(0, max), more: Math.max(0, all.length - max), text, used, paid };
}

/** Colour name for a container. Screens always show a word beside it. */
export function urgency(r, today) {
  if (r.pickedUp) return r.invoiceText ? 'orange' : 'grey';
  if (atTerminal(r, today)) {
    if (r.hold || !r.released) return 'amber';
    const lfd = lfdOf(r);
    if (!lfd) return 'amber';
    return today > lfd ? 'red' : today === lfd ? 'amber' : 'green';
  }
  return openPapers(r, today).some((p) => p.status === 'Overdue') ? 'red' : 'blue';
}

const NEXT_FOR = {
  commercialInvoice: 'Ask the supplier for the commercial invoice.',
  packingList: 'Ask the supplier for the packing list.',
  billOfLading: 'Get the bill of lading from the carrier.',
  isf: 'Send your broker the ISF sheet.',
  arrivalNotice: 'Ask the carrier for the arrival notice.',
  customsEntry: 'Send your broker the entry instructions.',
  customsRelease: 'Follow up the customs release with your broker.',
  deliveryOrder: 'Send the trucker the delivery order.',
};

/** The next thing to do, in one plain sentence. */
export function nextThing(r, today) {
  if (r.pickedUp) {
    if (r.invoiceText) return 'Check the bill before you pay it.';
    return r.emptyReturned ? 'Nothing left to do.' : 'Return the empty container.';
  }
  if (atTerminal(r, today)) {
    if (r.hold) return 'Ask your broker why it is held.';
    return r.released ? 'Send a truck.' : 'Get the customs release.';
  }
  if (r.eta && today > r.eta) return 'Record when the container was discharged.';
  const paper = openPapers(r, today).find((p) => p.due);
  return paper ? NEXT_FOR[paper.key] : 'Wait for the vessel. All papers are ready.';
}

/** The sentence and container for "do this first": the first container a truck should go to. */
export function doFirst(records, today, trucks) {
  const card = deskView(records, today, trucks).pickUp.find((x) => x.send);
  if (!card) return null;
  const now = costAt(card.r, today);
  const next = costAt(card.r, addDays(today, 1));
  const adds = now.ok && next.ok ? ` Waiting until tomorrow adds ${money(next.total - now.total)}.` : '';
  return { key: card.r.key, sentence: `Send a truck to ${card.r.container || card.r.bl}.${adds}` };
}

/** The number cards. Only adds up engine results. */
export function deskNumbers(records, today) {
  const view = deskView(records, today, 0);
  const running = records.filter((r) => !r.pickedUp).reduce((sum, r) => sum + (costToDate(r, today) || 0), 0);
  const difference = records.filter((r) => sectionOf(r, today) === 'invoices')
    .reduce((sum, r) => sum + Math.max(0, checkInvoice(r.invoiceText, { confirmed: r.invoiceConfirmed || {} }, r).difference || 0), 0);
  return {
    containers: records.length,
    running: money(running),
    isRunning: running > 0,
    onHold: view.hold.length,
    overdue: records.reduce((sum, r) => sum + documentStatus(r, today).filter((d) => d.status === 'Overdue').length, 0),
    difference: money(difference),
    hasDifference: difference > 0,
  };
}
