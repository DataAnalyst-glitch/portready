// The one external host: www.ecfr.gov. Cached for a day. A refused request is not worked around.
import { gunzipSync } from 'node:zlib';
import api from '@forge/api';
import { kvs } from '@forge/kvs';
import { matches, ruleStatus } from '../engine/rules.js';
import { TITLE19_SECTIONS, sectionText } from '../rules/text.js';
import { RULES_KEY } from './keys.js';
import { SNAPSHOT19 } from '../rules/snapshot19.js';

const BASE = 'https://www.ecfr.gov/api/versioner/v1';
const DAY = 86400000;

async function get(url) {
  const res = await api.fetch(url, { headers: { 'Accept-Encoding': 'gzip', Accept: '*/*' } });
  if (!res.ok) throw new Error(`eCFR ${new URL(url).pathname} returned ${res.status}`);
  let body = Buffer.from(await res.arrayBuffer());
  if (body[0] === 0x1f && body[1] === 0x8b) body = gunzipSync(body);
  return body.toString('utf8');
}

export async function ruleCheck(now = Date.now()) {
  const cached = await kvs.get(RULES_KEY);
  if (cached && now - cached.at < DAY) return cached.status;
  let status;
  try {
    const titles = JSON.parse(await get(`${BASE}/titles.json`));
    const dateOf = (n) => {
      const d = titles.titles.find((t) => t.number === n)?.up_to_date_as_of;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) throw new Error(`eCFR gave no date for title ${n}`);
      return d;
    };
    const [d19, d46] = [dateOf(19), dateOf(46)];
    const [xml46, ...xml19] = await Promise.all([
      get(`${BASE}/full/${d46}/title-46.xml?part=541`),
      ...TITLE19_SECTIONS.map((n) => get(`${BASE}/full/${d19}/title-19.xml?part=${n.split('.')[0]}&section=${n}`)),
    ]);
    const changed = TITLE19_SECTIONS.filter((n, i) => sectionText(xml19[i], n) !== SNAPSHOT19.sections[n]);
    if (!matches(xml46)) changed.push('46 CFR 541');
    const date = d19 < d46 ? d19 : d46;
    status = changed.length ? ruleStatus.changed() : ruleStatus.match(date);
    console.log(`eCFR check: ${status.state}, current to ${date}${changed.length ? `, changed: ${changed.join(', ')}` : ''}`);
  } catch (e) {
    console.warn(`eCFR check failed: ${e.message}`);
    status = ruleStatus.unreachable();
  }
  // A failure is retried after an hour rather than a day.
  await kvs.set(RULES_KEY, { at: status.state === 'unreachable' ? now - DAY + 3600000 : now, status });
  return status;
}
