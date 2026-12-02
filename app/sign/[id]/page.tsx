"use client";
import { useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Brand } from "@/components/brand";
import { ClientOnly } from "@/components/client-only";
import { SignaturePad } from "@/components/signature-pad";
import { data, write } from "@/lib/data/storage";
import type { Handoff } from "@/lib/data/types";
import { audit } from "@/lib/data/actions";
import { getSettings } from "@/lib/data/settings";
import { checklistIssues } from "@/lib/compare";
import { fmtDateTime, money } from "@/lib/format";

/** Public, mobile-first page where the driver reviews a report and signs remotely (simulated: data lives in this browser). */
export default function SignPage() {
  return (
    <ClientOnly>
      <SignBody />
    </ClientOnly>
  );
}

function SignBody() {
  const { id } = useParams<{ id: string }>();
  const token = useSearchParams().get("t");
  const [handoff, setHandoff] = useState<Handoff | null>(() => data.handoffs().find((h) => h.id === id) ?? null);
  const [sig, setSig] = useState("");
  const [error, setError] = useState("");
  const settings = getSettings();
  const trailer = data.trailers().find((t) => t.id === handoff?.trailerId);

  const shell = (children: React.ReactNode) => (
    <main className="min-h-screen bg-[#f6f7f9] p-4 sm:p-8">
      <div className="mx-auto max-w-xl space-y-4">
        <Brand />
        {children}
      </div>
    </main>
  );
  if (!handoff || !handoff.esign || handoff.esign.token !== token)
    return shell(
      <div className="rounded-xl border bg-white p-8 text-center">
        <p className="font-semibold">This signing link is not valid</p>
        <p className="mt-2 text-sm text-[#87949d]">Ask the yard staff to send a new eSign link.</p>
      </div>,
    );

  const driverName = handoff.rental?.driverName ?? data.drivers().find((d) => d.id === handoff.driverId)?.name ?? "Driver";
  const issues = checklistIssues(handoff.checklist);
  const signed = !!handoff.esign.signedAt;
  const submit = () => {
    if (!sig) return setError("Please sign in the box first.");
    const next: Handoff = { ...handoff, signature: sig, esign: { ...handoff.esign!, signedAt: new Date().toISOString() } };
    if (!write("handoffs", data.handoffs().map((h) => (h.id === next.id ? next : h)))) return;
    audit("Driver eSigned", `${handoff.id} · ${driverName}`, `/handoffs/${handoff.id}`, { id: "esign", name: driverName });
    setHandoff(next);
  };

  return shell(
    <>
      <section className="rounded-xl border bg-white p-5">
        <p className="text-xs font-semibold text-[#87949d]">{settings.companyName.toUpperCase()} · {handoff.id}</p>
        <h1 className="mt-1 text-2xl font-semibold text-[#10243e]">{handoff.type} report</h1>
        <p className="mt-1 text-sm text-[#87949d]">{trailer?.unit ?? handoff.trailerId} · {fmtDateTime(handoff.date)}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><p className="text-xs text-[#929da4]">Driver</p><p className="font-semibold">{driverName}</p></div>
          <div><p className="text-xs text-[#929da4]">Customer</p><p className="font-semibold">{handoff.rental?.customerName ?? "—"}</p></div>
          <div><p className="text-xs text-[#929da4]">Odometer</p><p className="font-semibold">{handoff.odometer?.toLocaleString() ?? "—"}</p></div>
          <div><p className="text-xs text-[#929da4]">Damage</p><p className={`font-semibold ${handoff.damageReported ? "text-red-600" : "text-green-700"}`}>{handoff.damageReported ? "Damage Reported" : "No Damage"}</p></div>
        </div>
        {handoff.charges && (
          <p className="mt-4 rounded-lg bg-[#f7f9fa] p-3 text-sm">Charges total: <b>{money(handoff.charges.total)}</b> ({handoff.charges.lines.filter((l) => !l.waived).length} lines)</p>
        )}
        <p className="mt-4 text-sm">{issues.length ? `${issues.length} checklist issue(s): ${issues.map((i) => i.item).join(", ")}.` : "No checklist issues recorded."}</p>
        {!!handoff.tires?.length && (
          <p className="mt-2 text-xs text-[#74828b]">Tires: {handoff.tires.map((t) => `${t.position} ${t.tread}/32`).join(" · ")}</p>
        )}
        {!!handoff.brakes?.length && (
          <p className="mt-1 text-xs text-[#74828b]">Brakes: {handoff.brakes.map((b) => `${b.position} ${b.lining}/8`).join(" · ")}</p>
        )}
      </section>
      <section className="rounded-xl border bg-white p-5">
        <p className="text-xs font-semibold tracking-wide text-[#87949d]">AGREEMENT</p>
        <p className="mt-2 text-sm leading-6">{handoff.agreementText ?? settings.agreementText}</p>
      </section>
      <section className="rounded-xl border bg-white p-5">
        {signed ? (
          <div className="text-center">
            <p className="text-lg font-semibold text-green-700">Thank you, signed</p>
            <p className="mt-1 text-sm text-[#74828b]">Signed {fmtDateTime(handoff.esign.signedAt!)}. The yard has been notified.</p>
          </div>
        ) : (
          <>
            <SignaturePad label={`${driverName}: sign here`} value={sig} onChange={setSig} />
            {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
            <button onClick={submit} className="mt-4 h-12 w-full rounded-lg bg-[#10243e] text-sm font-semibold text-white">Sign and submit</button>
          </>
        )}
      </section>
    </>,
  );
}
