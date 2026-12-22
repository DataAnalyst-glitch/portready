// The sample load, one small call at a time. Pure: the caller supplies the call.
import { DOCUMENTS } from './shipment.js';

export const SAMPLE_IDS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'];

export const documentsReady = (record) => DOCUMENTS.every((d) => record.docKeys?.[d.key]);

/** True when some samples exist but the set, or a sample's document tasks, is incomplete. */
export function samplesUnfinished(records) {
  const samples = records.filter((r) => r.sample);
  if (!samples.length) return false;
  return SAMPLE_IDS.some((id) => !samples.some((r) => r.sample === id && documentsReady(r)));
}

export async function runSampleLoad(call, onProgress = () => {}) {
  const ready = [];
  for (let i = 0; i < SAMPLE_IDS.length; i += 1) {
    const sample = SAMPLE_IDS[i];
    onProgress(`Loading shipment ${i + 1} of ${SAMPLE_IDS.length}`);
    for (const step of ['shipment', 'documents']) {
      const out = await call({ sample, step });
      if (out.error) return { ok: false, ready, failed: sample, error: out.error };
    }
    ready.push(sample);
  }
  return { ok: true, ready };
}
