/** Feature flags. Flip a flag to bring a hidden module back; nothing else needs to change. */
export const FEATURES = {
  /** Damage reports page, "Create damage report" buttons and damage items on the dashboard. */
  damageReports: false,
  /** Tire and brake wear charges (needs the per-1/32 and per-1/8 rates). Off: no wear lines, no rate fields; rent still billed. */
  wearCharges: false,
} as const;
