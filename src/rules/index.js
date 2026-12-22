// Every rule shown to a user is a real quote from the saved official text. No quote, no rule.
import { SNAPSHOT } from '../engine/rulesSnapshot.js';
import { SNAPSHOT19 } from './snapshot19.js';

const url = (title, section) => `https://www.ecfr.gov/current/title-${title}/section-${section}`;

// id: [title, section, paragraph, exact quote]
const QUOTES = {
  isfTiming: [19, '149.2', '(b)(1)', 'no later than 24 hours before the cargo is laden aboard the vessel at the foreign port'],
  isfStuffing: [19, '149.2', '(b)(3)', 'as early as possible, in no event later than 24 hours prior to arrival in a United States port'],
  isfElements: [19, '149.3', '(a)', 'the following elements must be provided for each good listed at the six-digit HTSUS number'],
  entryDocs: [19, '142.3', '(a)', 'the entry documentation required to secure the release of merchandise must consist of the following'],
  entryForm: [19, '142.3', '(a)(1)', 'CBP Form 3461 (appropriately modified), or its electronic equivalent'],
  rightToEnter: [19, '142.3', '(a)(2)', 'Evidence of the right to make entry'],
  commercialInvoice: [19, '142.3', '(a)(3)', 'A commercial invoice, except that in those instances listed in'],
  packingList: [19, '142.3', '(a)(4)', 'A packing list, where appropriate.'],
  otherDocs: [19, '142.3', '(a)(5)', 'Other documents which may be required by CBP or other Federal, State, or local agencies for a particular shipment.'],
  entryTime: [19, '142.2', '(a)', 'will be entered within 15 calendar days after landing from a vessel'],
  summaryTime: [19, '142.12', '(b)', 'shall be filed, with estimated duties attached, within 10 working days after the time of entry'],
  invoiceContents: [19, '141.86', '(a)', 'Each invoice of imported merchandise, must set forth the following information'],
  packingDetail: [19, '141.86', '(e)', 'Each invoice must state in adequate detail what merchandise is contained in each individual package.'],
  mpf: [19, '24.23', '(b)(1)', 'subject to the payment to CBP of an ad valorem fee of 0.3464 percent'],
  hmf: [19, '24.24', '(a)', 'subject to a port use fee of 0.125 percent (.00125) of its value'],
  hmfPaid: [19, '24.24', '(e)(2)', 'The fee must be paid by the importer by adding it to any normal duty, tax or fee payable at the time of formal entry processing.'],
  invoiceDue: [46, '541.6', '(b)(2)', 'The invoice due date'],
  requestWindow: [46, '541.8', '(a)', 'at least thirty (30) calendar days from the invoice issuance date'],
};

export const savedText = (title, section) => (title === 19 ? SNAPSHOT19.sections[section] : SNAPSHOT.sections[section]);
export const RULE_IDS = Object.keys(QUOTES);

export function rule(id) {
  const [title, section, paragraph, quote] = QUOTES[id];
  if (!savedText(title, section)?.includes(quote)) return null;
  return { rule: `${title} CFR ${section}${paragraph}`, quote, url: url(title, section), title, section };
}
