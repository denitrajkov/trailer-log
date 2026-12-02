import { read, write } from "./storage";
import { getSession } from "./session";
import { DEFAULT_SETTINGS, type DemoSettings } from "./defaults";

export { DEFAULT_SETTINGS };
export type { DemoSettings };

const key = () => `settings:${getSession().company_id}`;
export function getSettings(): DemoSettings {
  return { ...DEFAULT_SETTINGS, ...read<Partial<DemoSettings>>(key(), {}) };
}
export function saveSettings(s: DemoSettings) { return write(key(), s); }

export type Level = "good" | "warn" | "low";
export type TreadLevel = Level;
export function treadLevel(tread: number, s: DemoSettings): Level {
  return tread >= s.greenThreshold ? "good" : tread >= s.amberThreshold ? "warn" : "low";
}
/** Brake lining in 8ths: green >= brakeGreen, amber >= brakeAmber, red below. */
export function brakeLevel(lining: number, s: DemoSettings): Level {
  return lining >= s.brakeGreen ? "good" : lining >= s.brakeAmber ? "warn" : "low";
}
export const treadClasses: Record<Level, string> = {
  good: "bg-ok-soft border-ok-line text-ok-ink",
  warn: "bg-warn-soft border-warn-line text-warn-ink",
  low: "bg-danger-soft border-danger-line text-danger-ink",
};
/** status colours for fills/strokes/bars (non-text) */
export const levelColor: Record<Level, string> = { good: "#16a34a", warn: "#d97706", low: "#dc2626" };
/** the dark variants of the same colours, safe for text on a white/soft background (WCAG AA) */
export const levelInk: Record<Level, string> = { good: "#166534", warn: "#92400e", low: "#b91c1c" };
/** solid fills that carry white text (WCAG AA) */
export const levelSolid: Record<Level, string> = { good: "#15803d", warn: "#b45309", low: "#dc2626" };
export const REPLACED_COLOR = "#7c3aed";
export const REPLACED_INK = "#5b21b6";
