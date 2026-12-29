// Display-only formatting helpers. Arithmetic stays in money.ts and calculations.ts.
export const formatMoney = (amount: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2 }).format(amount);

export const originLabels = {
  'drawn-fact': 'Drawing',
  calculated: 'Calculated',
  'user-entered': 'User entered',
  'provisional-allowance': 'Allowance',
} as const;

export const reviewLabels = {
  reviewed: 'Reviewed',
  'review-needed': 'Needs review',
  unresolved: 'Unresolved',
} as const;

export const priceStatusLabels: Record<string, string> = {
  verified: 'Verified source',
  'user-imported': 'User supplied',
  demonstration: 'Demo',
  provisional: 'Web estimate, not verified',
  missing: 'Missing',
};
