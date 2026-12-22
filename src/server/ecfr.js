// The one external host: www.ecfr.gov. Cached for a day. A refused request is not worked around.
import { gunzipSync } from 'node:zlib';
import api from '@forge/api';
import { kvs } from '@forge/kvs';
import { matches, ruleStatus } from '../engine/rules.js';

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
  const cached = await kvs.get('ecfr');
  if (cached && now - cached.at < DAY) return cached.status;
  let status;
  try {
    const titles = JSON.parse(await get(`${BASE}/titles.json`));
    const date = titles.titles.find((t) => t.number === 46)?.up_to_date_as_of;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('eCFR gave no date for title 46');
    const xml = await get(`${BASE}/full/${date}/title-46.xml?part=541`);
    status = matches(xml) ? ruleStatus.match(date) : ruleStatus.changed();
    console.log(`eCFR check: ${status.state}, current to ${date}`);
  } catch (e) {
    console.warn(`eCFR check failed: ${e.message}`);
    status = ruleStatus.unreachable();
  }
  // A failure is retried after an hour rather than a day.
  await kvs.set('ecfr', { at: status.state === 'unreachable' ? now - DAY + 3600000 : now, status });
  return status;
}
