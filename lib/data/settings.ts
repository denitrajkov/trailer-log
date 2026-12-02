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
  good: "bg-green-50 border-green-200 text-green-700",
  warn: "bg-amber-50 border-amber-200 text-amber-700",
  low: "bg-red-50 border-red-200 text-red-700",
};
export const levelColor: Record<Level, string> = { good: "#2d8062", warn: "#c27b18", low: "#c94e4e" };
