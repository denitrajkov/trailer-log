/** Feature flags. Flip a flag to bring a hidden module back; nothing else needs to change. */
export const FEATURES = {
  /** Damage / Open issues: issues auto-created from checklist items, the Damage page, dashboard KPI and trailer issue sections. */
  damageReports: true,
  /** Tire and brake wear charges (needs the per-1/32 and per-1/8 rates). Off: no wear lines, no rate fields; rent still billed. */
  wearCharges: false,
} as const;
