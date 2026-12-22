// Dated fee data. The percentages are in 19 CFR 24.23 and 24.24; the limits change each fiscal year.
export const MPF_LIMITS = {
  from: '2026-10-01',
  to: '2027-09-30',
  minCents: 3458,
  maxCents: 67086,
  source: 'CBP Dec. 26-14, 91 FR 48398',
  url: 'https://www.govinfo.gov/content/pkg/FR-2026-07-31/pdf/2026-15530.pdf',
};
export const MPF_RATE = 0.003464;
export const HMF_RATE = 0.00125;
