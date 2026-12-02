import { data, write } from "./storage";
import type { AuditEvent } from "./types";
import { getSession } from "./session";
import { newId } from "./ids";

export function audit(action: string, detail: string, href?: string, actor?: { id: string; name: string }) {
  const user = getSession();
  const event: AuditEvent = {
    company_id: user.company_id,
    id: newId("audit"),
    userId: actor?.id ?? user.id,
    userName: actor?.name ?? user.name,
    action,
    detail,
    href,
    timestamp: new Date().toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }),
  };
  write("audit", [event, ...data.audit()]);
}

export function toast(message: string, tone: "success" | "error" | "info" = "success") {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("trailerlog-toast", { detail: { message, tone } }));
}
