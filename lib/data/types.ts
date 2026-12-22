export type TrailerStatus = "In Yard" | "Checked Out" | "Damaged";
export type Severity = "Major" | "Minor";
/** The office decision on a damage: charge the driver (amount + reason) or no charge (reason: pre-existing, road hazard, normal wear, other). */
export type Payer = "driver" | "company";
export interface Responsibility { payer: Payer; /** driver: charge in $ */ amount?: number; /** reason (required for both outcomes) */ reason?: string; by: string; at: string; driverId?: string; handoffId?: string; }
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
export interface BrakeReading { position: string; lining: number; /** photo of the brake (drum / lining) */ photo?: string; /** Check-in: the brake at this position was replaced (no wear is calculated). */ replaced?: boolean; }
/** Status changes caused by damage (becoming Damaged, returning to the yard). */
export interface StatusEvent { id: string; at: string; kind: "damaged" | "returned"; text: string; by: string; issueId?: string; }
/** A compliance document (photo or PDF) stored as a data URL. */
export interface ComplianceDoc { src: string; name: string; type: string; }
export interface Trailer {
  company_id: string; id: string; unit: string; status: TrailerStatus; type: TrailerType;
  make: string; model: string; year: number; vin: string; plate: string; plateState?: string; length: number;
  /** Compliance (yyyy-mm-dd): last annual DOT inspection, when it expires (date + 12 months, editable) and when the registration expires */
  inspectionDate?: string; inspectionExpiry?: string; registrationExpiry: string; inspectionDoc?: ComplianceDoc; registrationDoc?: ComplianceDoc;
  notes: string; currentDriverId?: string; tires: TireReading[]; tireEvents?: TireEvent[]; statusLog?: StatusEvent[]; brakes?: BrakeReading[]; photos?: string[];
  /** cover photo (a file under /images/trailers/<unit>/); trailers without one show a placeholder */ cover?: string;
}
export interface Driver { company_id: string; id: string; name: string; phone: string; status: "Active" | "Off duty"; currentTrailerId?: string; initials: string; }
export interface Customer { company_id: string; id: string; name: string; contact: string; phone: string; email: string; address: string; }
/** One entry in an issue's history timeline. */
export interface IssueEvent {
  id: string; at: string; by: string;
  kind: "reported" | "seen-again" | "released" | "severity" | "decision" | "repaired" | "closed";
  text: string; photos?: string[]; handoffId?: string;
}
/** Shared evidence for a stopped inspection. Never a rental or a transfer of custody. */
export interface YardInspection {
  id: string; company_id: string; trailerId: string; location: string; at: string; by: string;
  proposedDriverId: string; checklist: Record<string, ChecklistAnswer>;
  tires: TireReading[]; brakes: BrakeReading[]; photos: { angle: string; src: string }[];
  damageTags: string[]; video?: WalkAroundVideo;
}
/** A reported defect linked to a movement or a stopped yard inspection. */
export interface Issue {
  checklistKey?: string;
  relatedIssueId?: string;
  mechanical?: { kind: "Tire" | "Brake"; position: string; reading: number };
  yardInspectionId?: string;
  company_id: string; id: string; trailerId: string;
  /** checklist item, e.g. "Lights" */ item: string; note: string; photos: string[];
  reportedBy: string; reportedAt: string;
  /** the handoff it came from, and who had the trailer at the time */
  handoffId: string; handoffType: "Check-out" | "Check-in"; driverId: string; driverName: string;
  status: "Open" | "Repaired" | "Closed";
  /** the office decision (Damage page): charge or no charge. Undecided = NEW. */ responsibility?: Responsibility;
  /** MAJOR = safety related (trailer becomes Damaged), MINOR = cosmetic */ severity: Severity;
  resolution?: { kind: "repaired" | "closed"; at: string; by: string; note: string; photos?: string[]; cost?: number; repairedBy?: string };
  history: IssueEvent[];
}
/** Snapshot of an open issue that a trailer left the yard with (shown on the Check-out report / PDF). */
export interface KnownIssue { id: string; severity: Severity; item: string; note: string; reportedAt: string; }

export interface ChecklistAnswer {
  /** Extra incidents keep their own checklist key and evidence under the same category. */
  category?: string;
  condition?: "New" | "Existing" | "Worsened";
  ok: boolean; note: string; /** chosen option label */ value?: string; /** Check-out: an already open issue the new driver is not blamed for. */ known?: boolean; issueId?: string; /** set when the item is marked Issue (Minor = "Can rent: Yes", Major = "Can rent: No") */ severity?: Severity; }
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

export interface WalkAroundVideo {
  recordedAt: string; durationSec: number; sizeBytes: number; mimeType: string; recordedBy: string;
  source: "recorded" | "uploaded"; geo?: { lat: number; lng: number; accuracy?: number } | null;
  /** number of 360 spin frames stored for this handoff (0/undefined: none yet) */ spinFrames?: number;
  /** small JPEG data URL (a frame from the video): used as the poster and as the PDF thumbnail */ poster?: string;
}

export interface Handoff {
  company_id: string; id: string; trailerId: string; driverId: string; type: "Check-out" | "Check-in";
  date: string; status: "Completed"; createdBy?: string;
  /** Check-out stays Open until its matching Check-in closes it. */
  state?: "Open" | "Closed"; linkedId?: string;
  department?: string; location?: string; durationSec?: number; damageReported?: boolean;
  geo?: { lat: number; lng: number; accuracy?: number } | null;
  rental?: RentalInfo;
  checklist?: Record<string, ChecklistAnswer>; tires?: TireReading[]; brakes?: BrakeReading[];
  photos?: string[];
  /** Walk-around video: the file lives in the video store (lib/data/videos.ts) under this handoff's id; only metadata is kept here. */ video?: WalkAroundVideo;
  agreed?: boolean; agreementText?: string;
  signature?: string; staffSignature?: string;
  damageTags?: string[];
  comparison?: { tireChanges: string[]; newDamage: string[] };
  /** Check-out: open issues the trailer left with (acknowledged by the driver). */ knownIssues?: KnownIssue[]; issueAck?: boolean;
  /** Check-out: released although a tire / brake was below the safe threshold (reason required) */ release?: { reason: string; items: string[]; by: string; at: string };
  /** ids of the issues created from this handoff */ issueIds?: string[];
  charges?: Charges; comments?: Comment[]; esign?: ESign;
}
export interface AuditEvent { company_id: string; id: string; userId: string; userName: string; action: string; detail: string; timestamp: string; href?: string; }
export interface ActivityEvent { id: string; title: string; detail: string; time: string; tone: "orange" | "blue" | "green" | "red"; }
