// The one external host: www.ecfr.gov. A refused request is not worked around.
import { gunzipSync } from 'node:zlib';
import api from '@forge/api';
import { kvs } from '@forge/kvs';
import { cachedCheck, compareRules } from './ecfrCheck.js';
import { RULES_KEY } from './keys.js';

async function fetchOnce(url) {
  const res = await api.fetch(url, { headers: { 'Accept-Encoding': 'gzip', Accept: '*/*' } });
  let body = Buffer.from(await res.arrayBuffer());
  if (body[0] === 0x1f && body[1] === 0x8b) body = gunzipSync(body);
  return { status: res.status, body: body.toString('utf8') };
}

export const ruleCheck = (now = Date.now()) => cachedCheck({
  read: () => kvs.get(RULES_KEY),
  write: (value) => kvs.set(RULES_KEY, value),
  run: () => compareRules(fetchOnce),
  now,
});
