// Screen calls. The project always comes from the Forge context, never from the browser.
import Resolver from '@forge/resolver';
import { kvs } from '@forge/kvs';
import { applyChange, buildRecord } from '../engine/changes.js';
import { MAX_TEXT } from '../engine/invoice.js';
import { loadSampleStep } from './sampleLoad.js';
import { isDate } from '../engine/core.js';
import { DRAFT_TYPES } from '../engine/drafts.js';
import { draftPdf } from '../engine/pdf.js';
import { ruleCheck } from './ecfr.js';
import * as store from './store.js';
import { oldTzKey, tzKey } from './keys.js';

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
  // Remove what an earlier version kept against this user.
  if (context.accountId) await kvs.delete(oldTzKey(context.accountId));
  const permissions = await store.permissions(projectKey);
  if (!permissions.browse) return { error: 'You do not have permission to view this project.', forbidden: true };
  // The time zone is a setting of the space: the last page view wins.
  if (payload.timeZone) await kvs.set(tzKey(projectKey), String(payload.timeZone).slice(0, 60));
  return { permissions, shipments: await store.listShipments(projectKey) };
});

// One work item only: the shipment itself, or the shipment a paper sub-task belongs to.
define('panel', async ({ context, projectKey }) => {
  const info = await store.panelInfo(context.extension?.issue?.key);
  if (!info) return { record: null };
  const permissions = await store.permissions(projectKey);
  return { record: await mine(info.shipment, projectKey), document: info.document, permissions };
});

define('rules', async () => ({ status: await ruleCheck() }));

define('loadSample', async ({ payload, projectKey, today }) => loadSampleStep(store, projectKey, payload, today));

define('createShipment', async ({ payload, projectKey, today }) => {
  const { record, errors } = buildRecord(payload.input || {});
  if (errors) return { error: errors.join(' ') };
  const key = await store.createShipment(projectKey, record, today);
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

define('saveDocument', async ({ payload, projectKey }) => {
  const record = await mine(payload.key, projectKey);
  const spec = DRAFT_TYPES[payload.type];
  const text = String(payload.text || '').trim();
  if (!spec || !text || text.length > MAX_TEXT) return { error: 'The draft is empty, too long or of an unknown type.' };
  const target = record.docKeys?.[spec.doc] || record.key;
  await store.addComment(target, text);
  return { message: `Draft saved as a comment on ${target}. Nothing was sent, and the paper is not marked done.` };
});

define('savePdf', async ({ payload, projectKey, today }) => {
  const record = await mine(payload.key, projectKey);
  const spec = DRAFT_TYPES[payload.type];
  const text = String(payload.text || '').trim();
  if (!spec || !text || text.length > MAX_TEXT) return { error: 'The draft is empty, too long or of an unknown type.' };
  const pdf = await draftPdf({ type: payload.type, title: spec.title, text, record, today });
  if (pdf.error) return { error: pdf.error };
  await store.addAttachment(record.key, pdf.name, pdf.bytes);
  return { message: `PDF saved on ${record.key}.`, openKey: record.key };
});

export const handler = resolver.getDefinitions();
