import { read, write } from "./storage";
import { getSession } from "./session";

export type DemoSettings = {
  companyName: string; location: string; greenThreshold: number; amberThreshold: number; photoAngles: string[];
};
export const DEFAULT_SETTINGS: DemoSettings = {
  companyName: "Yopo Expedite", location: "Chicago, IL", greenThreshold: 6, amberThreshold: 4,
  photoAngles: ["Front", "Rear / doors", "Left side", "Right side", "Interior", "Left tire group", "Right tire group"],
};
const key = () => `settings:${getSession().company_id}`;
export function getSettings(): DemoSettings {
  return { ...DEFAULT_SETTINGS, ...read<Partial<DemoSettings>>(key(), {}) };
}
export function saveSettings(s: DemoSettings) { return write(key(), s); }

export type TreadLevel = "good" | "warn" | "low";
export function treadLevel(tread: number, s: DemoSettings): TreadLevel {
  return tread >= s.greenThreshold ? "good" : tread >= s.amberThreshold ? "warn" : "low";
}
export const treadClasses: Record<TreadLevel, string> = {
  good: "bg-green-50 border-green-200 text-green-700",
  warn: "bg-amber-50 border-amber-200 text-amber-700",
  low: "bg-red-50 border-red-200 text-red-700",
};
