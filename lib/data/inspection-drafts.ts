import { openDB } from "idb";
import type { BrakeReading, ChecklistAnswer, TireReading, WalkAroundVideo } from "./types";

export interface InspectionDraft {
  trailerId: string; checkoutId?: string; step: number; updated: number;
  driverId: string; when: string; location: string; customerId: string; newCustomer: string;
  dateOfRent: string; driverTruck: string; weeklyRent: string; tireRate: string; brakeRate: string;
  checklist: Record<string, ChecklistAnswer>; tires: TireReading[]; brakes: BrakeReading[];
  photos: { angle: string; src: string }[]; video: { blob: Blob; meta: WalkAroundVideo } | null;
  damageTags: string[]; tagNote: string; tagAngle: string; tagType: string;
}

// Separate from submitted evidence. IndexedDB structured cloning also preserves video blobs.
function connect() {
  return openDB("trailerlog-inspection-drafts", 1, { upgrade(db) { db.createObjectStore("drafts"); } });
}
let connection: ReturnType<typeof connect> | undefined;
const db = () => connection ??= connect();
export const drafts = {
  async list(prefix: string) {
    const keys = await (await db()).getAllKeys("drafts");
    return keys.map(String).filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length));
  },
  async read(key: string): Promise<InspectionDraft | undefined> { return (await db()).get("drafts", key); },
  async save(key: string, draft: InspectionDraft) { await (await db()).put("drafts", draft, key); },
  async finish(key: string) { await (await db()).delete("drafts", key); },
};
