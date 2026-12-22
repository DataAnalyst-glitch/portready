// Comparing the live 46 CFR 541.5 to 541.8 with the saved snapshot. Pure.
import { SNAPSHOT } from './rulesSnapshot.js';

export const OFFICIAL_URL = 'https://www.ecfr.gov/current/title-46/chapter-IV/subchapter-B/part-541';
export const SECTIONS = ['541.5', '541.6', '541.7', '541.8'];
export const SNAPSHOT_DATE = SNAPSHOT.date;

const decode = (s) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Plain text of each checked section, without citation footers. Null if any is missing. */
export function extractSections(xml) {
  const out = {};
  for (const n of SECTIONS) {
    const m = new RegExp(`<DIV8 N="${n.replace('.', '\\.')}"[^>]*>([\\s\\S]*?)</DIV8>`).exec(String(xml || ''));
    if (!m) return null;
    out[n] = decode(m[1].replace(/<CITA[\s\S]*?<\/CITA>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  }
  return out;
}

export const matches = (xml) => {
  const live = extractSections(xml);
  return !!live && SECTIONS.every((n) => live[n] === SNAPSHOT.sections[n]);
};

export const ruleStatus = {
  match: (date) => ({ state: 'match', message: `Rule text matches the official eCFR, current to ${date}`, url: OFFICIAL_URL }),
  changed: () => ({ state: 'changed', message: 'The official text has changed. Review the checks before relying on them.', url: OFFICIAL_URL }),
  unreachable: () => ({ state: 'unreachable', message: `Using the official text saved on ${SNAPSHOT.date}. eCFR is not answering right now; PortReady will check again.`, url: OFFICIAL_URL }),
};
