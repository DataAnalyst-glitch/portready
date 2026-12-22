// Agent and MCP output: every date is named for what it is and written like 17 Dec 2026.
import { money } from './core.js';
import { costToDate, lfdOf } from './shipment.js';
import { dateOrNull, deskView, openPapers, statusSentence } from './view.js';

export function labelled(r, today) {
  const paper = openPapers(r, today).find((d) => d.due);
  return {
    key: r.key,
    sample: !!r.sample,
    container: r.container,
    status: statusSentence(r, today),
    lastFreeDay: dateOrNull(lfdOf(r)),
    dischargedOn: dateOrNull(r.availableDate),
    collectedOn: dateOrNull(r.pickedUp),
    nextPaper: paper?.name || null,
    documentDue: dateOrNull(paper?.due),
    askBy: dateOrNull(r.invoiceFlag?.askBy),
    demurrageToDate: money(costToDate(r, today)),
  };
}

/** Same order as the page: collect, on hold, on the water, invoices, closed. */
export function todayRows(records, today) {
  const view = deskView(records, today, 0);
  return [...view.pickUp, ...view.hold, ...view.water, ...view.invoices, ...view.closed].map((x) => labelled(x.r, today));
}
