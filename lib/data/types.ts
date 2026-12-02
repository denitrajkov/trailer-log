export type TrailerStatus = "In Yard" | "Checked Out" | "In Maintenance" | "Out of Service";
export type TrailerType = "Dry Van" | "Reefer";
export type UserRole = "Admin" | "Dispatcher / Safety" | "Driver";

export interface Company { id: string; name: string; location: string; }
export interface DemoUser { id: string; company_id: string; name: string; email: string; role: UserRole; initials: string; }
export interface TireReading { position: string; brand: string; size: string; tread: number; history: number[]; }
export interface Trailer {
  company_id: string; id: string; unit: string; status: TrailerStatus; type: TrailerType;
  make: string; model: string; year: number; vin: string; plate: string; length: number;
  registrationExpiry: string; notes: string; currentDriverId?: string; tires: TireReading[]; photos?: string[];
}
export interface Driver { company_id: string; id: string; name: string; phone: string; status: "Active" | "Off duty"; currentTrailerId?: string; initials: string; }
export interface DamageReport {
  company_id: string; id: string; trailerId: string; title: string;
  status: "Open" | "Under review" | "Resolved"; severity: "Low" | "Medium" | "High";
  cost: number; reportedBy: string; date: string; description: string;
  /** Handoff the report was created from (its photos are shown on the report). */
  handoffId?: string;
}
export interface Handoff {
  company_id: string; id: string; trailerId: string; driverId: string; type: "Check-out" | "Check-in";
  date: string; status: "Completed" | "Pending review"; createdBy?: string;
  checklist?: Record<string, { ok: boolean; note: string }>; tires?: TireReading[]; photos?: string[];
  signature?: string; odometer?: number; destination?: string; damageTags?: string[];
  comparison?: { tireChanges: string[]; newDamage: string[] }; damageReportId?: string;
}
export interface AuditEvent { company_id: string; id: string; userId: string; userName: string; action: string; detail: string; timestamp: string; href?: string; }
export interface ActivityEvent { id: string; title: string; detail: string; time: string; tone: "orange" | "blue" | "green" | "red"; }
