// The eCFR comparison. Requests are passed in, so this runs in tests without Forge.
import { matches, ruleStatus } from '../engine/rules.js';
import { TITLE19_SECTIONS, sectionText } from '../rules/text.js';
import { SNAPSHOT19 } from '../rules/snapshot19.js';

const BASE = 'https://www.ecfr.gov/api/versioner/v1';
export const DAY = 86400000;
export const FAILURE_WAIT = 5 * 60000;
export const AT_ONCE = 3;
// The function is stopped at 25 seconds. The whole check gives up well before that.
export const LIMITS = { totalMs: 18000, attemptMs: 7000, waitMs: 500 };

const within = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('timeout')), ms);
  promise.then(resolve, reject).finally(() => clearTimeout(timer));
});

/** fetchOnce(url) gives {status, body}. One more try for a timeout, network error, 429 or 5xx only. */
async function request(fetchOnce, url, limits, deadline) {
  const path = url.slice(BASE.length);
  for (let attempt = 1; ; attempt += 1) {
    const left = deadline - Date.now();
    if (left <= 0) throw new Error(`eCFR ${path}: out of time`);
    let failure;
    try {
      const { status, body } = await within(fetchOnce(url), Math.min(limits.attemptMs, left));
      if (status >= 200 && status < 300) {
        // A bot-check page is a refusal. It is not retried or worked around.
        if (/^\s*<(!doctype html|html)/i.test(body)) throw Object.assign(new Error('returned a web page instead of data'), { final: true });
        return body;
      }
      failure = Object.assign(new Error(`returned ${status}`), { final: status !== 429 && status < 500 });
    } catch (e) {
      failure = e;
    }
    if (failure.final || attempt > 1 || deadline - Date.now() <= limits.waitMs) throw new Error(`eCFR ${path}: ${failure.message}`);
    await new Promise((resolve) => setTimeout(resolve, limits.waitMs));
  }
}

/** Runs the jobs with at most AT_ONCE in flight. The first failure stops new ones from starting. */
async function pool(jobs) {
  const results = [];
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < jobs.length) {
      const i = next;
      next += 1;
      try { results[i] = await jobs[i](); } catch (e) { failed = true; throw e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, jobs.length) }, worker));
  return results;
}

/** "match" only when every section was fetched, compared and equal. */
export async function compareRules(fetchOnce, limits = LIMITS) {
  const deadline = Date.now() + limits.totalMs;
  const get = (url) => request(fetchOnce, url, limits, deadline);
  try {
    const titles = JSON.parse(await get(`${BASE}/titles.json`));
    const dateOf = (n) => {
      const d = titles.titles.find((t) => t.number === n)?.up_to_date_as_of;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) throw new Error(`eCFR gave no date for title ${n}`);
      return d;
    };
    const [d19, d46] = [dateOf(19), dateOf(46)];
    const [xml46, ...xml19] = await pool([
      () => get(`${BASE}/full/${d46}/title-46.xml?part=541`),
      ...TITLE19_SECTIONS.map((n) => () => get(`${BASE}/full/${d19}/title-19.xml?part=${n.split('.')[0]}&section=${n}`)),
    ]);
    const changed = TITLE19_SECTIONS.filter((n, i) => sectionText(xml19[i], n) !== SNAPSHOT19.sections[n]);
    if (!matches(xml46)) changed.push('46 CFR 541');
    const date = d19 < d46 ? d19 : d46;
    const status = changed.length ? ruleStatus.changed() : ruleStatus.match(date);
    console.log(`eCFR check: ${status.state}, current to ${date}${changed.length ? `, changed: ${changed.join(', ')}` : ''}`);
    return status;
  } catch (e) {
    console.warn(`eCFR check failed: ${e.message}`);
    return ruleStatus.unreachable();
  }
}

/** A success is kept for a day, a failure for five minutes. */
export async function cachedCheck({ read, write, run, now = Date.now() }) {
  const cached = await read();
  if (cached && now - cached.at < DAY) return cached.status;
  const status = await run();
  await write({ at: status.state === 'unreachable' ? now - DAY + FAILURE_WAIT : now, status });
  return status;
}
