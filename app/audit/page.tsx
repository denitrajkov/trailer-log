"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { data } from "@/lib/data/storage";
import type { AuditEvent } from "@/lib/data/types";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";

const PAGE_SIZE = 25;

export default function AuditPage() {
  const [events] = useState<AuditEvent[]>(() => data.audit());
  const [q, setQ] = useState("");
  const [user, setUser] = useState("All");
  const [action, setAction] = useState("All");
  const [page, setPage] = useState(1);
  const router = useRouter();
  const users = Array.from(new Set(events.map((e) => e.userName))).sort();
  const actions = Array.from(new Set(events.map((e) => e.action))).sort();
  const filtered = events.filter(
    (e) =>
      (user === "All" || e.userName === user) &&
      (action === "All" || e.action === action) &&
      `${e.userName} ${e.action} ${e.detail} ${e.timestamp}`.toLowerCase().includes(q.toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const sel = "h-10 rounded-lg border px-3 text-sm";
  return (
    <Shell>
      <div>
        <p className="text-sm text-[#87949d]">Security</p>
        <h1 className="mt-1 text-[28px] font-semibold text-[#10243e]">Audit log</h1>
      </div>
      <div className="mt-6 rounded-xl border bg-white">
        <div className="flex flex-wrap items-center gap-3 border-b p-3">
          <div className="flex h-10 min-w-56 flex-1 items-center gap-2 rounded-lg border px-3">
            <Search size={16} className="text-[#87949d]" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search user, action, record or date"
              className="w-full text-sm outline-none"
            />
          </div>
          <select
            aria-label="User"
            value={user}
            onChange={(e) => {
              setUser(e.target.value);
              setPage(1);
            }}
            className={sel}
          >
            <option value="All">User: All</option>
            {users.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
          <select
            aria-label="Action"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            className={sel}
          >
            <option value="All">Action: All</option>
            {actions.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </div>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-[#fafbfc] text-xs text-[#87949d]">
                <tr>
                  <th className="px-5 py-3">Time</th>
                  <th>User</th>
                  <th>Action</th>
                  <th className="px-5">Details</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} onClick={() => e.href && router.push(e.href)} className={`border-b last:border-0 ${e.href ? "cursor-pointer hover:bg-[#f7f9fa]" : ""}`}>
                    <td className="whitespace-nowrap px-5 py-4 text-[#87949d]">{e.timestamp}</td>
                    <td className="font-semibold">{e.userName}</td>
                    <td>{e.action}</td>
                    <td className="px-5 text-[#87949d]">{e.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center text-sm text-[#87949d]">No audit events found</div>
        )}
        <div className="flex items-center justify-between border-t px-5 py-3 text-sm text-[#87949d]">
          <span>
            {filtered.length} event{filtered.length === 1 ? "" : "s"} · page {current} / {pages}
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
    </Shell>
  );
}
