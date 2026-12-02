import { data, write } from "./data/storage";
import { audit } from "./data/actions";
import { getSession } from "./data/session";
import { checklistIssues } from "./compare";
import type { DamageReport, Handoff } from "./data/types";

export function nextDamageId() {
  const max = data.damages().reduce((m, d) => Math.max(m, Number(d.id.replace(/\D/g, "")) || 0), 1000);
  return `DMG-${max + 1}`;
}

/** Creates a damage report pre-filled from a (check-in) handoff and links the two. Returns null if storage failed. */
export function createDamageFromHandoff(handoff: Handoff): DamageReport | null {
  const trailer = data.trailers().find((t) => t.id === handoff.trailerId);
  const issues = checklistIssues(handoff.checklist);
  const tags = handoff.damageTags ?? [];
  const parts = [...tags, ...issues.map((i) => `${i.item}${i.note ? `: ${i.note}` : ""}`)];
  const report: DamageReport = {
    company_id: getSession().company_id,
    id: nextDamageId(),
    trailerId: handoff.trailerId,
    title: tags[0] ? tags[0] : issues[0] ? `${issues[0].item} issue found at ${handoff.type.toLowerCase()}` : "Damage found at inspection",
    status: "Open",
    severity: parts.length >= 3 ? "High" : parts.length === 2 ? "Medium" : "Low",
    cost: 0,
    reportedBy: getSession().name,
    date: new Date().toLocaleDateString("en-US"),
    description: parts.length ? `Found during ${handoff.type.toLowerCase()} ${handoff.id}: ${parts.join("; ")}.` : `Reported from ${handoff.type.toLowerCase()} ${handoff.id}.`,
    handoffId: handoff.id,
  };
  if (!write("damages", [report, ...data.damages()])) return null;
  write("handoffs", data.handoffs().map((h) => (h.id === handoff.id ? { ...h, damageReportId: report.id } : h)));
  audit("Damage report created", `${report.id} — ${trailer?.unit ?? handoff.trailerId} (from ${handoff.id})`, "/damages");
  return report;
}
