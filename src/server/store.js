// Jira reads and writes, always as the current user so Jira permissions apply.
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { DOCUMENTS, documentStatus } from '../engine/shipment.js';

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
  return { ...data, key: issue.key, invoiceText: invoice?.text || '', invoiceConfirmed: invoice?.confirmed || {} };
};

const indexKey = (projectKey) => `index:${projectKey}`;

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

/** Creates one work item per shipment and one child (or linked) work item per document. */
export async function createShipments(projectKey, records, today) {
  if (!validProjectKey(projectKey)) throw new Error('Open PortReady from a Jira project.');
  const { main, sub } = await issueTypes(projectKey);
  const parents = await bulkCreate(records.map((r) => ({
    fields: {
      project: { key: projectKey },
      issuetype: { id: main.id },
      summary: summaryOf(r),
      labels: ['portready-shipment', ...(r.sample ? ['portready-sample'] : [])],
    },
    properties: [
      { key: PROP, value: stored(r) },
      ...(r.invoiceText ? [{ key: INVOICE_PROP, value: { text: r.invoiceText, confirmed: {} } }] : []),
    ],
  })));
  const ids = parents.map((p) => Number(p.id));
  const known = (await kvs.get(indexKey(projectKey))) || [];
  await kvs.set(indexKey(projectKey), [...known, ...ids].slice(-500));

  let linkType = null;
  if (!sub) {
    const types = (await jira(route`/rest/api/3/issueLinkType`)).issueLinkTypes || [];
    linkType = types.find((t) => t.name === 'Relates') || types[0] || null;
  }
  const children = records.flatMap((r, i) => documentStatus(r, today).map((d) => ({
    fields: {
      project: { key: projectKey },
      issuetype: { id: (sub || main).id },
      ...(sub ? { parent: { key: parents[i].key } } : {}),
      summary: `${d.name} · ${r.sample ? 'SAMPLE ' : ''}${r.container || r.bl}`.slice(0, 250),
      labels: ['portready-doc'],
    },
    ...(linkType ? { update: { issuelinks: [{ add: { type: { name: linkType.name }, outwardIssue: { key: parents[i].key } } }] } } : {}),
    properties: [{ key: 'portready-doc', value: { shipment: parents[i].key, document: d.key } }],
  })));
  const docs = await bulkCreate(children);

  // Remember each document's work item, so it can be closed when marked done.
  await Promise.all(parents.map(async (p, i) => {
    const mine = docs.slice(i * DOCUMENTS.length, (i + 1) * DOCUMENTS.length);
    const docKeys = Object.fromEntries(DOCUMENTS.map((d, n) => [d.key, mine[n]?.key]));
    await saveRecord(p.key, { ...records[i], docKeys });
  }));
  const finished = records.flatMap((r, i) => DOCUMENTS.map((d, n) => (r.docsDone?.[d.key] ? docs[i * DOCUMENTS.length + n].key : null))).filter(Boolean);
  for (let i = 0; i < finished.length; i += 10) await Promise.all(finished.slice(i, i + 10).map(closeIssue));
  return parents.map((p) => p.key);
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
