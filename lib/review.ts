import type { UserRole } from "./data/types";

/** Only Admin and Dispatcher / Safety decide damage charges and repairs (the Damage page). */
export const canReview = (role: UserRole) => role === "Admin" || role === "Dispatcher / Safety";
