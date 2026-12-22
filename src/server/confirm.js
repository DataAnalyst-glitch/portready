// Confirm-first: the first call previews, the second must carry a hash of the same payload and state.
import { createHash } from 'node:crypto';

const stable = (v) => {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
};

export const tokenFor = (action, payload, state) =>
  createHash('sha256').update(stable({ action, payload, state })).digest('hex').slice(0, 32);

export async function confirmFirst({ action, payload, state, token, preview, write }) {
  const expected = tokenFor(action, payload, state);
  if (token !== expected) {
    return {
      saved: false,
      preview,
      confirmToken: expected,
      message: token
        ? 'Nothing was saved. The details or the record changed. Show this new preview and ask again.'
        : 'Nothing was saved yet. Show the full preview, get a clear yes, then call again with the same inputs and this confirmToken.',
    };
  }
  return { saved: true, ...(await write()) };
}
