// Jira reads and writes, always as the current user so Jira permissions apply.
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { DOCUMENTS, documentStatus } from '../engine/shipment.js';
import { docsKey, indexKey } from './keys.js';
import { withSampleTrade } from '../engine/trade.js';

const PROP = 'portready';
const INVOICE_PROP = 'portready-invoice';
const PROPERTY_LIMIT = 32768;

export const validIssueKey = (k) => typeof k === 'string' && /^[A-Z][A-Z0-9_]{1,19}-\d{1,9}$/.test(k);
export const validProjectKey = (k) => typeof k === 'string' && /^[A-Z][A-Z0-9_]{1,19}$/.test(k);

async function jira(path, options = {}) {
  const res = await api.asUser().requestJira(path, {
    ...options,
    headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (res.status === 204) return null;
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    const detail = [...(data?.errorMessages || []), ...Object.values(data?.errors || {}).filter((x) => typeof x === 'string')].join(' ');
    const message = res.status === 401 || res.status === 403
      ? 'You do not have permission for this in Jira. Ask a project admin.'
      : `Jira returned ${res.status}. ${detail}`.trim();
    const error = new Error(message);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

const send = (method, path, body) => jira(path, { method, body: JSON.stringify(body) });

const adf = (text) => ({
  type: 'doc',
  version: 1,
  content: String(text).split('\n').map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })),
});

const toRecord = (issue) => {
  const data = issue.properties?.[PROP];
  if (!data) return null;
  const invoice = issue.properties?.[INVOICE_PROP];
  return withSampleTrade({ ...data, key: issue.key, invoiceText: invoice?.text || '', invoiceConfirmed: invoice?.confirmed || {} });
};


export async function listShipments(projectKey) {
  const scope = validProjectKey(projectKey) ? `project = "${projectKey}" AND ` : '';
  // Recently created ids are passed so that search reflects them at once.
  const recent = scope ? ((await kvs.get(indexKey(projectKey))) || []).slice(-50) : [];
  const records = [];
  let nextPageToken;
  for (let page = 0; page < 5; page += 1) {
    const data = await send('POST', route`/rest/api/3/search/jql`, {
      jql: `${scope}labels = portready-shipment ORDER BY created ASC`,
      fields: ['summary'],
      properties: [PROP, INVOICE_PROP],
      maxResults: 100,
      ...(recent.length ? { reconcileIssues: recent } : {}),
      ...(nextPageToken ? { nextPageToken } : {}),
    });
    records.push(...(data.issues || []).map(toRecord).filter(Boolean));
    nextPageToken = data.nextPageToken;
    if (!nextPageToken) break;
  }
  return records;
}

/** Which shipment a work item is about, or null. */
export async function panelInfo(key) {
  if (!validIssueKey(key)) return null;
  const issue = await jira(route`/rest/api/3/issue/${key}?fields=summary&properties=${`${PROP},portready-doc`}`);
  if (issue.properties?.[PROP]) return { shipment: key, document: null };
  const doc = issue.properties?.['portready-doc'];
  return doc && validIssueKey(doc.shipment) ? { shipment: doc.shipment, document: doc.document } : null;
}

export async function getShipment(key) {
  if (!validIssueKey(key)) throw new Error('That is not a Jira issue key.');
  const issue = await jira(route`/rest/api/3/issue/${key}?fields=summary&properties=${`${PROP},${INVOICE_PROP}`}`);
  const record = toRecord(issue);
  if (!record) throw new Error(`${key} is not a PortReady shipment.`);
  return record;
}

const stored = ({ key, invoiceText, invoiceConfirmed, invoiceFlag, ...record }) => record;

export async function saveRecord(key, record) {
  if (!validIssueKey(key)) throw new Error('That is not a Jira issue key.');
  await send('PUT', route`/rest/api/3/issue/${key}/properties/${PROP}`, stored(record));
}

export async function saveInvoice(key, text, confirmed = {}) {
  if (!validIssueKey(key)) throw new Error('That is not a Jira issue key.');
  const body = { text: String(text), confirmed };
  if (JSON.stringify(body).length > PROPERTY_LIMIT) {
    throw new Error(`This invoice text is too long to save. Jira allows ${PROPERTY_LIMIT} characters. Paste only the invoice.`);
  }
  await send('PUT', route`/rest/api/3/issue/${key}/properties/${INVOICE_PROP}`, body);
}

export async function addComment(key, text) {
  if (!validIssueKey(key)) throw new Error('That is not a Jira issue key.');
  await send('POST', route`/rest/api/3/issue/${key}/comment`, { body: adf(text) });
}

/** Attaches a file to a work item, as the user. */
export async function addAttachment(key, name, bytes) {
  if (!validIssueKey(key)) throw new Error('That is not a Jira issue key.');
  const edge = `portready${Date.now().toString(16)}`;
  const head = `--${edge}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/pdf\r\n\r\n`;
  const body = Buffer.concat([Buffer.from(head), Buffer.from(bytes), Buffer.from(`\r\n--${edge}--\r\n`)]);
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}/attachments`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'X-Atlassian-Token': 'no-check', 'Content-Type': `multipart/form-data; boundary=${edge}` },
    body,
  });
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'You do not have permission to attach files in this project.' : `Jira did not accept the file (${res.status}).`);
}

async function issueTypes(projectKey) {
  const data = await jira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes?maxResults=100`);
  const types = data.issueTypes || data.values || [];
  const standard = types.filter((t) => !t.subtask && (t.hierarchyLevel ?? 0) === 0);
  const main = standard.find((t) => t.name === 'Task') || standard[0];
  if (!main) throw new Error('This project has no work item type PortReady can use.');
  const sub = types.find((t) => t.subtask) || null;
  for (const type of [main, sub].filter(Boolean)) await checkFields(projectKey, type);
  return { main, sub };
}

/** Names what is missing before anything is created. */
async function checkFields(projectKey, type) {
  const data = await jira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes/${type.id}?maxResults=200`);
  const fields = data.fields || data.values || [];
  const id = (f) => f.fieldId || f.key;
  if (!fields.some((f) => id(f) === 'labels')) {
    throw new Error(`PortReady needs the Labels field on the "${type.name}" work type in this project. Ask a project admin to add it, then try again. Nothing was created.`);
  }
  const extra = fields.filter((f) => f.required && !f.hasDefaultValue && !['summary', 'project', 'issuetype', 'parent', 'labels', 'reporter'].includes(id(f)));
  if (extra.length) {
    throw new Error(`The "${type.name}" work type requires ${extra.map((f) => f.name).join(', ')}, which PortReady cannot fill in. Make it optional or use another project. Nothing was created.`);
  }
}

async function bulkCreate(issueUpdates) {
  const created = [];
  for (let i = 0; i < issueUpdates.length; i += 50) {
    const data = await send('POST', route`/rest/api/3/issue/bulk`, { issueUpdates: issueUpdates.slice(i, i + 50) });
    if (data.errors?.length) {
      const first = data.errors[0].elementErrors;
      throw new Error(`Jira could not create every work item. ${Object.entries(first?.errors || {}).map(([field, why]) => `${field}: ${why}`).join(' ')} ${(first?.errorMessages || []).join(' ')}`.trim());
    }
    created.push(...data.issues);
  }
  return created;
}

const summaryOf = (r) => [r.sample ? `SAMPLE ${r.sample}` : null, r.container || r.bl, r.vessel].filter(Boolean).join(' · ').slice(0, 250);

/** Creates the shipment work item only. */
export async function createParent(projectKey, record) {
  if (!validProjectKey(projectKey)) throw new Error('Open PortReady from a Jira project.');
  const { main } = await issueTypes(projectKey);
  const [parent] = await bulkCreate([{
    fields: {
      project: { key: projectKey },
      issuetype: { id: main.id },
      summary: summaryOf(record),
      labels: ['portready-shipment', ...(record.sample ? ['portready-sample'] : [])],
    },
    properties: [
      { key: PROP, value: stored(record) },
      ...(record.invoiceText ? [{ key: INVOICE_PROP, value: { text: record.invoiceText, confirmed: {} } }] : []),
    ],
  }]);
  const known = (await kvs.get(indexKey(projectKey))) || [];
  await kvs.set(indexKey(projectKey), [...known, Number(parent.id)].slice(-500));
  return parent.key;
}

/** Document work items already made for a shipment, so a repeated call never duplicates them. */
async function existingDocs(projectKey, key, hasSubtasks) {
  const found = { ...((await kvs.get(docsKey(key))) || {}) };
  const scope = hasSubtasks ? ` AND parent = ${key}` : '';
  let nextPageToken;
  for (let page = 0; page < 10; page += 1) {
    const data = await send('POST', route`/rest/api/3/search/jql`, {
      jql: `project = "${projectKey}" AND labels = portready-doc${scope} ORDER BY created ASC`,
      fields: ['summary'],
      properties: ['portready-doc'],
      maxResults: 100,
      ...(nextPageToken ? { nextPageToken } : {}),
    });
    for (const issue of data.issues || []) {
      const p = issue.properties?.['portready-doc'];
      if (p?.shipment === key && !found[p.document]) found[p.document] = issue.key;
    }
    nextPageToken = data.nextPageToken;
    if (!nextPageToken) break;
  }
  return found;
}

/** One child (or linked) work item per document. Safe to repeat. */
export async function createDocuments(projectKey, record, today) {
  const { main, sub } = await issueTypes(projectKey);
  const have = await existingDocs(projectKey, record.key, !!sub);
  let linkType = null;
  if (!sub) {
    const types = (await jira(route`/rest/api/3/issueLinkType`)).issueLinkTypes || [];
    linkType = types.find((t) => t.name === 'Relates') || types[0] || null;
  }
  const missing = documentStatus(record, today).filter((d) => !have[d.key]);
  const created = await bulkCreate(missing.map((d) => ({
    fields: {
      project: { key: projectKey },
      issuetype: { id: (sub || main).id },
      ...(sub ? { parent: { key: record.key } } : {}),
      summary: `${d.name} · ${record.sample ? 'SAMPLE ' : ''}${record.container || record.bl}`.slice(0, 250),
      labels: ['portready-doc'],
    },
    ...(linkType ? { update: { issuelinks: [{ add: { type: { name: linkType.name }, outwardIssue: { key: record.key } } }] } } : {}),
    properties: [{ key: 'portready-doc', value: { shipment: record.key, document: d.key } }],
  })));
  const docKeys = { ...have, ...Object.fromEntries(missing.map((d, i) => [d.key, created[i].key])) };
  await kvs.set(docsKey(record.key), docKeys);
  await Promise.all(DOCUMENTS.filter((d) => record.docsDone?.[d.key]).map((d) => closeIssue(docKeys[d.key])));
  // Saved last: a complete set of docKeys means this step finished.
  await saveRecord(record.key, { ...record, docKeys });
}

export async function createShipment(projectKey, record, today) {
  const key = await createParent(projectKey, record);
  await createDocuments(projectKey, { ...record, key }, today);
  return key;
}

/** Best effort: the record in the property is what counts. */
export async function closeIssue(key) {
  if (!validIssueKey(key)) return;
  try {
    const { transitions } = await jira(route`/rest/api/3/issue/${key}/transitions`);
    const done = transitions.find((t) => t.to?.statusCategory?.key === 'done');
    if (done) await send('POST', route`/rest/api/3/issue/${key}/transitions`, { transition: { id: done.id } });
  } catch (e) {
    console.warn(`Could not close ${key}: ${e.message}`);
  }
}

/** wanted: [{id, summary}]. Creates only those not created before. */
export async function createFollowUps(record, wanted) {
  const have = record.followUps || {};
  const fresh = wanted.filter((w) => !have[w.id]);
  if (!fresh.length) return [];
  const projectKey = record.key.split('-')[0];
  const { main } = await issueTypes(projectKey);
  const created = await bulkCreate(fresh.map((w) => ({
    fields: { project: { key: projectKey }, issuetype: { id: main.id }, summary: w.summary.slice(0, 250), labels: ['portready-followup'] },
    properties: [{ key: 'portready-followup', value: { shipment: record.key, id: w.id } }],
  })));
  await saveRecord(record.key, { ...record, followUps: { ...have, ...Object.fromEntries(fresh.map((w, i) => [w.id, created[i].key])) } });
  return created.map((c) => c.key);
}

export async function permissions(projectKey) {
  const names = 'BROWSE_PROJECTS,CREATE_ISSUES,EDIT_ISSUES,ADD_COMMENTS';
  const data = await jira(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=${names}`);
  const has = (n) => !!data.permissions?.[n]?.havePermission;
  return { browse: has('BROWSE_PROJECTS'), create: has('CREATE_ISSUES'), edit: has('EDIT_ISSUES'), comment: has('ADD_COMMENTS') };
}
