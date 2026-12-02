/** Pure defaults (no storage access) so the seed data and settings can share them. */
export type ChecklistOption = { label: string; issue: boolean };
export type ChecklistItem = { id: string; label: string; options: ChecklistOption[] };
export type RentRounding = "up" | "nearest" | "exact";

export type DemoSettings = {
  companyName: string; location: string; timeZone: string; address: string; phone: string; email: string; invoiceFooter: string;
  greenThreshold: number; amberThreshold: number; brakeGreen: number; brakeAmber: number;
  photoAngles: string[]; departments: string[]; defaultDepartment: string; yards: string[];
  weeklyRent: number; tireRate: number; brakeRate: number; rentRounding: RentRounding;
  agreementText: string; checklist: ChecklistItem[];
};

export const OK_ISSUE: ChecklistOption[] = [{ label: "OK", issue: false }, { label: "Issue", issue: true }];
export const EQUIPMENT: ChecklistOption[] = [
  { label: "Present, Good Condition", issue: false },
  { label: "Present, Damaged", issue: true },
  { label: "Not Present", issue: false },
];
export const BOX_CONDITION: ChecklistOption[] = [
  { label: "Clean no damage", issue: false },
  { label: "Dirty", issue: false },
  { label: "Damaged", issue: true },
];
const item = (label: string, options: ChecklistOption[] = OK_ISSUE): ChecklistItem => ({ id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label, options });

export const DEFAULT_CHECKLIST: ChecklistItem[] = [
  item("Lights"), item("Doors"), item("Seals / locks"), item("Floor"), item("Roof"), item("Walls"),
  item("Landing gear"), item("Brakes / air lines"), item("Mud flaps"), item("Reflective tape"),
  item("Inflation System", EQUIPMENT), item("Skirts", EQUIPMENT), item("GPS Tracking device", EQUIPMENT),
  item("Box Condition", BOX_CONDITION),
];

export const DEFAULT_AGREEMENT =
  "I, THE UNDERSIGNED, AS THE LESSEE OR ITS AGENT, ACKNOWLEDGE THE CONDITION OF THE VEHICLE HEREIN. UPON TERMINATION, I CONSENT TO AND APPROVE ANY AND ALL REPAIRS TO RETURN VEHICLE TO DOT STANDARDS, AND PROPER WORKING CONDITION, SUBJECT TO EXCEPTIONS NOTED ON OUTBOUND INSPECTION.";

export const DEFAULT_SETTINGS: DemoSettings = {
  companyName: "Yopo Expedite", location: "Chicago, IL", timeZone: "America/Chicago", address: "1200 W Pershing Rd, Chicago, IL 60609", phone: "(312) 555-0100", email: "billing@yopo.com",
  invoiceFooter: "Payment due within 15 days of invoice date. Thank you for renting with Yopo Expedite.",
  greenThreshold: 6, amberThreshold: 4, brakeGreen: 5, brakeAmber: 3,
  photoAngles: ["Front", "Rear / doors", "Left side", "Right side", "Interior", "Left tire group", "Right tire group"],
  departments: ["Rental", "Internal", "Maintenance"], defaultDepartment: "Rental", yards: ["Chicago Yard"],
  weeklyRent: 350, tireRate: 12, brakeRate: 25, rentRounding: "up",
  agreementText: DEFAULT_AGREEMENT, checklist: DEFAULT_CHECKLIST,
};

export const TIRE_POSITIONS = ["1RO", "1RI", "1LO", "1LI", "2RO", "2RI", "2LO", "2LI"];
export const BRAKE_POSITIONS = ["1AR", "1AL", "2AR", "2AL"];
