// What a shipment costs, why, when and to whom. Only from stored values and dated rules.
import { addDays, diffDays, money, shortDate, tableMoney } from './core.js';
import { atTerminal, costAt } from './shipment.js';
import { HMF_RATE, MPF_LIMITS, MPF_RATE } from '../rules/fees.js';
import { rule } from '../rules/index.js';
import { ENTRY_SUMMARY_DUE } from './papers.js';

export const ESTIMATE_LABEL = 'Estimate for a formal entry; exemptions are not applied';

export function mpfCents(valueCents, entryDate) {
  if (entryDate < MPF_LIMITS.from || entryDate > MPF_LIMITS.to) return null;
  return Math.min(MPF_LIMITS.maxCents, Math.max(MPF_LIMITS.minCents, Math.round(valueCents * MPF_RATE)));
}
export const hmfCents = (valueCents) => Math.round(valueCents * HMF_RATE);

export function costPlan(record, today) {
  const trade = record.trade || {};
  const value = trade.customsValue ? Math.round(Number(trade.customsValue) * 100) : null;
  const landing = record.availableDate || record.eta || today;
  const entryDate = record.docsDone?.customsEntry || (landing > today ? landing : today);
  const rows = [];
  const add = (cost, cents, why, ruleId, when, paidTo, note) => {
    const r = ruleId ? rule(ruleId) : null;
    rows.push({ cost, cents, amount: cents === null ? note : money(cents), why, rule: r?.rule || null, quote: r?.quote || null, url: r?.url || null, whenDue: when, paidTo });
  };
  const needsValue = 'Needs the customs value';
  const mpf = value === null ? null : mpfCents(value, entryDate);
  add('Merchandise processing fee', mpf, '0.3464 percent of customs value, within the fiscal year 2027 limits', 'mpf', 'With the entry summary', 'CBP',
    value === null ? needsValue : `Check the new CBP notice for an entry on ${shortDate(entryDate)}`);
  if (rows[0].cents !== null) Object.assign(rows[0], { source: MPF_LIMITS.source, sourceUrl: MPF_LIMITS.url });
  add('Harbor maintenance fee', value === null ? null : hmfCents(value), '0.125 percent of customs value', 'hmf', 'At formal entry processing', 'CBP', needsValue);
  const rate = trade.dutyRate !== undefined ? Number(trade.dutyRate) : null;
  add('Customs duty', value !== null && rate !== null ? Math.round((value * rate) / 100) : null,
    rate !== null ? `${trade.dutyRate} percent, your rate` : 'The rate depends on the HTS classification', 'summaryTime',
    ENTRY_SUMMARY_DUE, 'CBP',
    rate !== null ? needsValue : 'Needs the HTS number and duty rate from your customs broker');

  const terms = 'On the invoice due date';
  if (record.pickedUp || atTerminal(record, today)) {
    const now = costAt(record, record.pickedUp || today);
    add('Demurrage so far', now.ok ? now.total : null, now.sentence, null, terms, 'Billing party on the invoice', 'cannot check');
    if (!record.pickedUp) {
      const next = costAt(record, addDays(today, 1));
      add('Demurrage if collected tomorrow', next.ok ? next.total : null,
        next.ok && now.ok ? `${money(next.total - now.total)} more than today, at your tariff rates` : next.sentence, null, terms, 'Billing party on the invoice', 'cannot check');
    }
  }

  for (const row of rows) if (row.cost.startsWith('Demurrage')) row.source = 'Your tariff: free days and daily rates on this shipment';

  const fmt = tableMoney(rows.map((r) => r.cents));
  for (const row of rows) if (row.cents !== null) row.amount = fmt(row.cents);

  const counted = rows.filter((r) => r.cost !== 'Demurrage if collected tomorrow');
  const known = counted.filter((r) => r.cents !== null);
  const left = counted.filter((r) => r.cents === null).map((r) => r.cost.toLowerCase());
  const total = known.length ? fmt(known.reduce((sum, r) => sum + r.cents, 0)) : 'cannot check';
  return {
    rows,
    total,
    totalLabel: `${ESTIMATE_LABEL}${left.length ? `. Not included: ${left.join(', ')}` : ''}`,
    needs: value === null ? ['Customs value in USD'] : [],
    entryDateUsed: entryDate,
    daysToEntryDeadline: diffDays(today, addDays(landing, 15)),
  };
}
