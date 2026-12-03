"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { data } from "@/lib/data/storage";
import type { Handoff } from "@/lib/data/types";
import { audit, toast } from "@/lib/data/actions";
import { checklistIssues } from "@/lib/compare";
import { money } from "@/lib/format";
import { FEATURES } from "@/lib/features";
import { getSettings } from "@/lib/data/settings";
import { Download, ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { decisionClass, decisionLabel, reviewStatusClass } from "@/lib/review";

const PAGE_SIZE = 20;
const csvCell = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;

function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  return (
    <Shell>
      <ReportsFromUrl />
    </Shell>
  );
}

/** Reads ?from= / ?to= (e.g. from the dashboard chart); re-mounts when they change. */
function ReportsFromUrl() {
  const sp = useSearchParams();
  return <ReportsBody key={sp.toString()} initialFrom={sp.get("from") || ""} initialTo={sp.get("to") || ""} initialStatus={sp.get("status") || "All"} />;
}

function ReportsBody({ initialFrom, initialTo, initialStatus }: { initialFrom: string; initialTo: string; initialStatus: string }) {
  const router = useRouter();
  const [handoffs] = useState<Handoff[]>(() => data.handoffs());
  const [trailers] = useState(() => data.trailers());
  const [drivers] = useState(() => data.drivers());
  const [trailer, setTrailer] = useState("All");
  const [driver, setDriver] = useState("All");
  const [type, setType] = useState("All");
  const [status, setStatus] = useState(initialStatus);
  const [department, setDepartment] = useState("All");
  const [rentalState, setRentalState] = useState("All");
  const [customer, setCustomer] = useState("All");
  const [customers] = useState(() => data.customers());
  const departments = getSettings().departments;
  const [dateFrom, setDateFrom] = useState(initialFrom);
  const [dateTo, setDateTo] = useState(initialTo);
  const [page, setPage] = useState(1);
  const unit = (id: string) => trailers.find((t) => t.id === id)?.unit || id;
  const driverName = (id: string) => drivers.find((d) => d.id === id)?.name || id;

  const filtered = handoffs.filter((h) => {
    const d = new Date(h.date).getTime();
    return (
      (trailer === "All" || h.trailerId === trailer) &&
      (driver === "All" || h.driverId === driver) &&
      (type === "All" || h.type === type) &&
      (status === "All" || h.status === status) &&
      (department === "All" || h.department === department) &&
      (rentalState === "All" || h.state === rentalState) &&
      (customer === "All" || h.rental?.customerId === customer) &&
      (!dateFrom || d >= new Date(`${dateFrom}T00:00:00`).getTime()) &&
      (!dateTo || d <= new Date(`${dateTo}T23:59:59`).getTime())
    );
  });
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const billed = filtered.reduce((sum, h) => sum + (h.charges?.total ?? 0), 0);
  const withIssues = filtered.filter((h) => checklistIssues(h.checklist).length || h.damageTags?.length).length;

  const exportCsv = () => {
    downloadCsv("trailerlog-handoffs.csv", [
      ["Handoff", "Type", "Open/Closed", "Department", "Location", "Trailer", "Customer", "Driver", "Date", "Review status", "Decision", "Decision amount", "Reviewed by", "Duration (s)", "Created by", "Checklist issues", "Damage tags", "Charges total"],
      ...filtered.map((h) => [h.id, h.type, h.state ?? "", h.department ?? "", h.location ?? "", unit(h.trailerId), h.rental?.customerName ?? "", driverName(h.driverId), new Date(h.date).toISOString(), h.status, h.review ? decisionLabel(h.review.decision) : "", h.review?.amount ?? "", h.review?.by ?? "", h.durationSec ?? "", h.createdBy ?? "", checklistIssues(h.checklist).length, (h.damageTags ?? []).join("; "), h.charges ? h.charges.total : ""]),
    ]);
    audit("CSV report exported", `${filtered.length} handoff records`);
    toast(`Exported ${filtered.length} handoffs`);
  };
  const exportDamages = () => {
    const d = data.issues();
    downloadCsv("trailerlog-issues.csv", [
      ["Issue", "Trailer", "Item", "Note", "Status", "Reported by", "Reported at", "Driver at the time", "Found at", "Resolved at", "Resolution", "Repair cost"],
      ...d.map((r) => [r.id, unit(r.trailerId), r.item, r.note, r.status, r.reportedBy, r.reportedAt, r.driverName, r.handoffId, r.resolution?.at ?? "", r.resolution?.note ?? "", r.resolution?.cost ?? ""]),
    ]);
    audit("CSV report exported", `${d.length} issues`);
    toast(`Exported ${d.length} issues`);
  };
  const sel = "h-10 rounded-lg border px-3 text-sm";
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Operations</p>
          <h1 className="mt-1 text-[28px] font-bold text-navy">Reports</h1>
        </div>
        <div className="flex gap-2">
          {FEATURES.damageReports && (
            <button onClick={exportDamages} className="flex items-center gap-2 rounded-lg border bg-white px-4 py-2.5 text-sm font-semibold">
              <Download size={16} />
              Issues CSV
            </button>
          )}
          <button onClick={exportCsv} className="flex items-center gap-2 rounded-lg bg-navy px-4 py-2.5 text-sm font-semibold text-white">
            <Download size={16} />
            Export handoffs CSV
          </button>
        </div>
      </div>
      <div className="mt-6 grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2 xl:grid-cols-5">
        <select aria-label="Trailer" value={trailer} onChange={(e) => reset(setTrailer)(e.target.value)} className={sel}>
          <option value="All">Trailer: All</option>
          {trailers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.unit}
            </option>
          ))}
        </select>
        <select aria-label="Driver" value={driver} onChange={(e) => reset(setDriver)(e.target.value)} className={sel}>
          <option value="All">Driver: All</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select aria-label="Type" value={type} onChange={(e) => reset(setType)(e.target.value)} className={sel}>
          <option value="All">Type: All</option>
          <option>Check-out</option>
          <option>Check-in</option>
        </select>
        <select aria-label="Status" value={status} onChange={(e) => reset(setStatus)(e.target.value)} className={sel}>
          <option value="All">Status: All</option>
          <option>Completed</option>
          <option>Pending review</option>
          <option>Reviewed</option>
        </select>
        <select aria-label="Department" value={department} onChange={(e) => reset(setDepartment)(e.target.value)} className={sel}>
          <option value="All">Department: All</option>
          {departments.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <select aria-label="Open or closed" value={rentalState} onChange={(e) => reset(setRentalState)(e.target.value)} className={sel}>
          <option value="All">Open/Closed: All</option>
          <option>Open</option>
          <option>Closed</option>
        </select>
        <select aria-label="Customer" value={customer} onChange={(e) => reset(setCustomer)(e.target.value)} className={sel}>
          <option value="All">Customer: All</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input aria-label="Date from" type="date" value={dateFrom} onChange={(e) => reset(setDateFrom)(e.target.value)} className={sel} />
        <input aria-label="Date to" type="date" value={dateTo} onChange={(e) => reset(setDateTo)(e.target.value)} className={sel} />
      </div>
      <h2 className="mt-6 text-lg font-semibold text-navy">Handoffs</h2>
      <p className="mt-1 text-sm text-muted">
        {filtered.length} handoff{filtered.length === 1 ? "" : "s"} · {withIssues} with issues or damage · {money(billed)} billed on check-ins
      </p>
      <div className="mt-3 overflow-hidden rounded-xl border bg-white">
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-panel text-xs text-muted">
                <tr>
                  <th className="px-6 py-3">Type</th>
                  <th>Trailer</th>
                  <th>Customer</th>
                  <th>Driver</th>
                  <th>Date</th>
                  <th className="px-6">Status</th>
                  <th>Decision</th>
                  <th>Created by</th>
                  <th className="px-6">Issues</th>
                  <th>Open/Closed</th>
                  <th className="px-6 text-right">Charges</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((h) => (
                  <tr key={h.id} className="cursor-pointer border-b last:border-0 hover:bg-accent-soft" onClick={() => router.push(`/handoffs/${h.id}`)}>
                    <td className="px-6 py-4">
                      <span data-testid="type-pill" className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${h.type === "Check-out" ? "bg-info-soft text-info-ink" : "bg-ok-soft text-ok-ink"}`}>
                        <span className={`h-2 w-2 rounded-full ${h.type === "Check-out" ? "bg-info-solid" : "bg-ok-solid"}`} />
                        {h.type}
                      </span>
                    </td>
                    <td>
                      <button data-testid="trailer-link" onClick={(e) => { e.stopPropagation(); router.push(`/trailers/${h.trailerId}`); }} className="font-semibold text-link underline-offset-2 hover:underline">
                        {unit(h.trailerId)}
                      </button>
                    </td>
                    <td>{h.rental?.customerName ?? "—"}</td>
                    <td>{driverName(h.driverId)}</td>
                    <td>{new Date(h.date).toLocaleDateString("en-US")}</td>
                    <td className="px-6">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${reviewStatusClass[h.status]}`}>{h.status}</span>
                    </td>
                    <td data-testid="decision-cell">
                      {h.review ? (
                        <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${decisionClass[h.review.decision]}`}>
                          {decisionLabel(h.review.decision)}
                          {h.review.decision === "driver-charge" && h.review.amount !== undefined ? ` · ${money(h.review.amount)}` : ""}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{h.createdBy || "—"}</td>
                    <td className="px-6">{checklistIssues(h.checklist).length + (h.damageTags?.length ?? 0)}</td>
                    <td>{h.state ?? "—"}</td>
                    <td className="px-6 text-right">{h.charges ? money(h.charges.total) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center text-sm text-muted">No matching reports</div>
        )}
        <div className="flex items-center justify-between border-t px-6 py-3 text-sm text-muted">
          <span>
            Page {current} / {pages}
          </span>
          <div className="flex gap-1">
            <button aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)} className="rounded border p-2 disabled:opacity-40">
              <ChevronLeft size={16} />
            </button>
            <button aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)} className="rounded border p-2 disabled:opacity-40">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
