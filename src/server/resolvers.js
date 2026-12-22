// Screen calls. The project always comes from the Forge context, never from the browser.
import Resolver from '@forge/resolver';
import { kvs } from '@forge/kvs';
import { applyChange, buildRecord } from '../engine/changes.js';
import { MAX_TEXT } from '../engine/invoice.js';
import { sampleShipments } from '../engine/samples.js';
import { isDate } from '../engine/core.js';
import { ruleCheck } from './ecfr.js';
import * as store from './store.js';

const resolver = new Resolver();

const define = (name, fn) => resolver.define(name, async ({ payload, context }) => {
  const projectKey = context.extension?.project?.key;
  if (!store.validProjectKey(projectKey)) return { error: 'Open PortReady from a Jira project.' };
  const today = isDate(payload?.today) ? payload.today : new Date().toISOString().slice(0, 10);
  try {
    return await fn({ payload: payload || {}, context, projectKey, today });
  } catch (e) {
    if (e.status === undefined && /AUTHENTICATION|consent/i.test(`${e.name} ${e.message}`)) throw e;
    console.warn(`${name} failed: ${e.message}`);
    return { error: e.message, forbidden: e.status === 401 || e.status === 403 };
  }
});

async function mine(key, projectKey) {
  const record = await store.getShipment(key);
  if (record.key.split('-')[0] !== projectKey) throw new Error('That shipment is in another project.');
  return record;
}

define('load', async ({ payload, context, projectKey }) => {
  if (payload.timeZone && context.accountId) await kvs.set(`tz:${context.accountId}`, String(payload.timeZone).slice(0, 60));
  const permissions = await store.permissions(projectKey);
  if (!permissions.browse) return { error: 'You do not have permission to view this project.', forbidden: true };
  return { permissions, shipments: await store.listShipments(projectKey) };
});

define('rules', async () => ({ status: await ruleCheck() }));

define('loadSamples', async ({ projectKey, today }) => {
  const existing = new Set((await store.listShipments(projectKey)).map((r) => r.sample).filter(Boolean));
  const missing = sampleShipments(today).filter((r) => !existing.has(r.sample));
  if (!missing.length) return { message: 'The sample shipments are already loaded.' };
  await store.createShipments(projectKey, missing, today);
  return { message: `Loaded ${missing.length} sample shipments.` };
});

define('createShipment', async ({ payload, projectKey, today }) => {
  const { record, errors } = buildRecord(payload.input || {});
  if (errors) return { error: errors.join(' ') };
  const [key] = await store.createShipments(projectKey, [record], today);
  return { key, message: `Shipment ${key} created with its document tasks.` };
});

define('updateShipment', async ({ payload, projectKey, today }) => {
  const record = await mine(payload.key, projectKey);
  const change = applyChange(record, payload.change, payload.value, today);
  if (change.error) return { error: change.error };
  await store.saveRecord(record.key, change.record);
  if (change.document && record.docKeys?.[change.document]) await store.closeIssue(record.docKeys[change.document]);
  return { message: change.summary };
});

define('saveInvoice', async ({ payload, projectKey }) => {
  const record = await mine(payload.key, projectKey);
  const text = String(payload.text || '');
  if (text.length > MAX_TEXT) return { error: `The invoice text is longer than ${MAX_TEXT} characters. Paste only the invoice.` };
  await store.saveInvoice(record.key, text, payload.confirmed || {});
  return { message: `Invoice saved on ${record.key}.` };
});

define('saveRequest', async ({ payload, projectKey }) => {
  const record = await mine(payload.key, projectKey);
  const text = String(payload.text || '').trim();
  if (!text || text.length > MAX_TEXT) return { error: 'The request text is empty or too long.' };
  await store.addComment(record.key, text);
  return { message: `Request saved as a comment on ${record.key}. Nothing was sent outside Jira.` };
});

export const handler = resolver.getDefinitions();
