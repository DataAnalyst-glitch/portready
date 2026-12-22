// One sample, one step per call, so each call stays well inside the 25 second limit.
import { sampleShipments } from '../engine/samples.js';
import { documentsReady } from '../engine/loader.js';

export async function loadSampleStep(store, projectKey, { sample, step } = {}, today) {
  const wanted = sampleShipments(today).find((r) => r.sample === sample);
  if (!wanted || !['shipment', 'documents'].includes(step)) return { error: 'Unknown sample step.' };
  const existing = (await store.listShipments(projectKey)).find((r) => r.sample === sample);
  if (step === 'shipment') {
    return existing ? { key: existing.key, skipped: true } : { key: await store.createParent(projectKey, wanted) };
  }
  if (!existing) return { error: 'The shipment is not in Jira yet. Select Continue.' };
  if (documentsReady(existing)) return { key: existing.key, skipped: true };
  await store.createDocuments(projectKey, existing, today);
  return { key: existing.key };
}
