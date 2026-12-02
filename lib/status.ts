import type { TrailerStatus } from "./data/types";

/** Trailer status pills: soft background + dark text, colour only for meaning. */
export const trailerStatusClass: Record<TrailerStatus, string> = {
  "In Yard": "bg-ok-soft text-ok-ink",
  "Checked Out": "bg-info-soft text-info-ink",
  "In Maintenance": "bg-warn-soft text-warn-ink",
  "Out of Service": "bg-danger-soft text-danger-ink",
};
