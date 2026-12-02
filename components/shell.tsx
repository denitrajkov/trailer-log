"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Brand } from "./brand";
import {
  LayoutDashboard,
  Truck,
  ClipboardCheck,
  TriangleAlert,
  Users,
  Building2,
  QrCode,
  BarChart3,
  ScrollText,
  Settings,
  Search,
  Menu,
  X,
  PackageCheck,
  LogOut,
} from "lucide-react";
import { getSessionOrNull, clearSession, canAccess } from "@/lib/data/session";
import { audit, toast } from "@/lib/data/actions";
import { data } from "@/lib/data/storage";
import { getSettings } from "@/lib/data/settings";
import { usePathname, useRouter } from "next/navigation";

const navGroups = [
  { label: "Overview", items: [["Dashboard", "/dashboard", LayoutDashboard], ["Trailers", "/trailers", Truck]] },
  { label: "Inspections", items: [["Start inspection", "/start-inspection", ClipboardCheck], ["Check-in", "/check-in", PackageCheck]] },
  { label: "Manage", items: [["Damage reports", "/damages", TriangleAlert], ["Drivers", "/drivers", Users], ["Customers", "/customers", Building2], ["QR labels", "/qr-labels", QrCode]] },
  { label: "Admin", items: [["Reports", "/reports", BarChart3], ["Audit log", "/audit", ScrollText], ["Settings", "/settings", Settings]] },
] as const;

const noop = () => () => {};

/**
 * App frame. Pages read localStorage while rendering, so the frame only renders its
 * content after hydration (no server/client mismatch) and only with a valid session.
 */
export function Shell({ children }: { children: React.ReactNode }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted) return <div className="min-h-screen bg-[#f6f7f9]" />;
  return <ShellInner>{children}</ShellInner>;
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const pathname = usePathname();
  const session = getSessionOrNull();
  const settings = getSettings();
  const allowed = !!session && canAccess(session.role, pathname);

  useEffect(() => {
    if (!session) router.replace("/login");
    else if (!allowed) {
      toast("That page is not available for your role", "error");
      router.replace("/dashboard");
    }
  }, [session, allowed, router]);

  if (!session || !allowed) return <div className="min-h-screen bg-[#f6f7f9]" />;

  const q = query.trim().toLowerCase();
  const results = q
    ? data
        .trailers()
        .filter((t) => `${t.unit} ${t.vin} ${t.plate}`.toLowerCase().includes(q))
        .slice(0, 6)
    : [];
  const visibleGroups = navGroups
    .map((g) => ({ label: g.label, items: g.items.filter(([, href]) => canAccess(session.role, href)) }))
    .filter((g) => g.items.length);
  const logout = () => {
    audit("Logged out", `${session.role} session ended`);
    clearSession();
    toast("Logged out successfully");
    router.push("/login");
  };

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-[#172b3a]">
      {open && <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[248px] border-r border-[#e7e9ec] bg-white transition-transform lg:translate-x-0 print:hidden ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex h-[72px] items-center justify-between px-6">
          <Brand />
          <button className="lg:hidden" aria-label="Close menu" onClick={() => setOpen(false)}>
            <X size={20} />
          </button>
        </div>
        <nav className="h-[calc(100vh-160px)] overflow-y-auto px-3 py-1">
          {visibleGroups.map((g) => (
            <div key={g.label} className="mb-3">
              <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[#9aa5ad]">{g.label}</p>
              {g.items.map(([label, href, Icon]) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setOpen(false)}
                    className={`mb-1 flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] font-medium transition hover:bg-[#edf3f8] hover:text-[#15324d] ${active ? "bg-[#edf3f8] text-[#15324d]" : "text-[#667580]"}`}
                  >
                    <Icon size={18} />
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="absolute bottom-0 left-0 right-0 border-t p-4">
          <div className="flex items-center gap-3 p-2">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-[#dfe8ef] text-xs font-bold">{session.initials}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{session.name}</p>
              <p className="text-xs text-[#86929b]">{session.role}</p>
            </div>
            <button onClick={logout} aria-label="Log out" title="Log out" className="rounded-lg p-2 text-[#b44b4b] hover:bg-[#fff4f4]">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      <div className="lg:pl-[248px] print:pl-0">
        <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between gap-3 border-b border-[#e7e9ec] bg-white/95 px-5 backdrop-blur lg:px-8 print:hidden">
          <button className="lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>
            <Menu size={22} />
          </button>
          <div className="relative hidden w-[360px] md:block">
            <div className="flex items-center gap-2 rounded-lg border border-[#e3e7ea] bg-[#fafbfc] px-3 py-2 text-sm">
              <Search size={16} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search trailers, VIN or plate..."
                className="w-full bg-transparent outline-none"
              />
            </div>
            {query && (
              <div className="absolute top-[44px] w-full rounded-xl border bg-white p-2 shadow-xl">
                {results.length ? (
                  results.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        router.push(`/trailers/${t.id}`);
                        setQuery("");
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-[#f5f7f8]"
                    >
                      <div>
                        <p className="text-sm font-semibold">{t.unit}</p>
                        <p className="text-xs text-[#8a969f]">
                          {t.make} · {t.plate}
                        </p>
                      </div>
                      <span className="text-xs text-[#8a969f]">{t.status}</span>
                    </button>
                  ))
                ) : (
                  <p className="p-3 text-sm text-[#8a969f]">No matching trailers</p>
                )}
              </div>
            )}
          </div>
          <div className="relative ml-auto flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold">{session.name}</p>
              <p className="text-xs text-[#87939c]">
                {settings.companyName} · {session.role}
              </p>
            </div>
            <button
              onClick={() => setProfileOpen(!profileOpen)}
              aria-label="Account menu"
              className="grid h-9 w-9 place-items-center rounded-full bg-[#10243e] text-xs font-bold text-white"
            >
              {session.initials}
            </button>
            {profileOpen && (
              <div className="absolute right-0 top-12 w-60 rounded-lg border bg-white p-2 shadow-xl">
                <div className="px-3 py-2">
                  <p className="text-xs font-semibold">{session.email}</p>
                  <p className="mt-1 text-xs text-[#8a969f]">
                    {settings.companyName} · {settings.location}
                  </p>
                </div>
                <button onClick={logout} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-[#b44b4b] hover:bg-[#fff4f4]">
                  <LogOut size={15} />
                  Logout
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="p-5 lg:p-8 print:p-0">{children}</main>
      </div>
    </div>
  );
}
