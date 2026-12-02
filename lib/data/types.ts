export type TrailerStatus = "In Yard" | "Checked Out" | "In Maintenance" | "Out of Service";
export type TrailerType = "Dry Van" | "Reefer";
export type UserRole = "Admin" | "Dispatcher / Safety" | "Driver";

export interface Company { id: string; name: string; location: string; }
export interface DemoUser { id: string; company_id: string; name: string; email: string; role: UserRole; initials: string; }
/** Tire position: axle number + Right/Left + Outer/Inner, e.g. "1RO". `tread` is in 32nds. */
export interface TireSpec { brand: string; size: string; tread: number; }
export interface TireReading {
  position: string; brand: string; size: string; tread: number; history: number[];
  /** proof photo of the tread gauge */ gauge?: string;
  /** Check-in: this position got a new tire; replacedFrom is the tire that left at check-out. */
  replaced?: boolean; replacedFrom?: TireSpec;
}
/** A tire was swapped at a position (Check-in or Edit Trailer). Shown in the trailer timeline. */
export interface TireEvent { id: string; at: string; position: string; source: "check-in" | "edit"; by: string; handoffId?: string; from: TireSpec; to: TireSpec; }
/** Brake position: axle + "A" + Right/Left, e.g. "1AR". `lining` is the lining remaining in 8ths (8 = new). */
export interface BrakeReading { position: string; lining: number; /** Check-in: the brake at this position was replaced (no wear is calculated). */ replaced?: boolean; }
/** A trailer sent to maintenance (from a check-in review) and the log of sending / returning it. */
export interface MaintenanceStay { since: string; reason: string; handoffId?: string; by: string; }
export interface MaintenanceEvent { id: string; at: string; kind: "sent" | "returned"; note: string; cost?: number; by: string; handoffId?: string; }
export interface Trailer {
  company_id: string; id: string; unit: string; status: TrailerStatus; type: TrailerType;
  make: string; model: string; year: number; vin: string; plate: string; plateState?: string; length: number;
  registrationExpiry: string; notes: string; currentDriverId?: string; tires: TireReading[]; tireEvents?: TireEvent[]; maintenance?: MaintenanceStay; maintenanceLog?: MaintenanceEvent[]; brakes?: BrakeReading[]; photos?: string[];
}
export interface Driver { company_id: string; id: string; name: string; phone: string; status: "Active" | "Off duty"; currentTrailerId?: string; initials: string; }
export interface Customer { company_id: string; id: string; name: string; contact: string; phone: string; email: string; address: string; }
export interface DamageReport {
  company_id: string; id: string; trailerId: string; title: string;
  status: "Open" | "Under review" | "Resolved"; severity: "Low" | "Medium" | "High";
  cost: number; reportedBy: string; date: string; description: string;
  /** Handoff the report was created from (its photos are shown on the report). */
  handoffId?: string;
}

export interface ChecklistAnswer { ok: boolean; note: string; /** chosen option label */ value?: string; }
export interface RentalInfo {
  customerId: string; customerName: string; dateOfRent: string; driverName: string; driverTruck: string;
  unit: string; vin: string; year: number; make: string; plate: string; plateState: string;
  weeklyRent: number; tireRate: number; brakeRate: number;
}
export interface ChargeLine {
  id: string; kind: "rent" | "tire" | "brake" | "damage" | "other"; label: string;
  qty: number; unit: string; rate: number; amount: number;
  /** e.g. "Tire replaced" */ flag?: string;
  waived?: boolean; /** reason for a waive/adjustment (required) */ reason?: string; /** amount before a manual adjustment */ adjustedFrom?: number;
}
export interface Charges { lines: ChargeLine[]; days: number; weeks: number; total: number; computedAt: string; }
export interface Comment { id: string; author: string; at: string; text: string; }
export interface ESign { token: string; requestedAt: string; requestedBy: string; signedAt?: string; }

export type ReviewDecision = "no-damage" | "driver-charge" | "not-driver" | "maintenance";
export interface Review { decision: ReviewDecision; /** driver-charge: amount in $ */ amount?: number; /** reason (required for charge / not driver) */ reason?: string; note?: string; by: string; at: string; }

export interface Handoff {
  company_id: string; id: string; trailerId: string; driverId: string; type: "Check-out" | "Check-in";
  date: string; /** review status */ status: "Completed" | "Pending review" | "Reviewed"; createdBy?: string;
  /** Outcome of the Admin / Dispatcher review of a "Pending review" check-in. */
  review?: Review;
  /** Check-out stays Open until its matching Check-in closes it. */
  state?: "Open" | "Closed"; linkedId?: string;
  department?: string; location?: string; durationSec?: number; damageReported?: boolean;
  geo?: { lat: number; lng: number; accuracy?: number } | null;
  rental?: RentalInfo;
  checklist?: Record<string, ChecklistAnswer>; tires?: TireReading[]; brakes?: BrakeReading[];
  photos?: string[]; /** "idb:<id>" references to videos stored in IndexedDB */ videos?: string[];
  agreed?: boolean; agreementText?: string;
  signature?: string; staffSignature?: string;
  damageTags?: string[];
  comparison?: { tireChanges: string[]; newDamage: string[] }; damageReportId?: string;
  charges?: Charges; comments?: Comment[]; esign?: ESign;
}
export interface AuditEvent { company_id: string; id: string; userId: string; userName: string; action: string; detail: string; timestamp: string; href?: string; }
export interface ActivityEvent { id: string; title: string; detail: string; time: string; tone: "orange" | "blue" | "green" | "red"; }
