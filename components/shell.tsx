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
  { label: "Inspections", items: [["Check-out", "/check-out", ClipboardCheck], ["Check-in", "/check-in", PackageCheck]] },
  { label: "Manage", items: [["Damage", "/damages", TriangleAlert], ["Drivers", "/drivers", Users], ["Customers", "/customers", Building2], ["QR labels", "/qr-labels", QrCode]] },
  { label: "Admin", items: [["Reports", "/reports", BarChart3], ["Audit log", "/audit", ScrollText], ["Settings", "/settings", Settings]] },
] as const;

const noop = () => () => {};

/**
 * App frame. Pages read localStorage while rendering, so the frame only renders its
 * content after hydration (no server/client mismatch) and only with a valid session.
 */
export function Shell({ children }: { children: React.ReactNode }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted) return <div className="min-h-screen bg-canvas" />;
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

  if (!session || !allowed) return <div className="min-h-screen bg-canvas" />;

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
    <div className="min-h-screen bg-canvas text-ink">
      {open && <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[248px] bg-navy text-on-navy transition-transform lg:visible lg:translate-x-0 print:hidden ${open ? "translate-x-0" : "invisible -translate-x-full"}`}
      >
        <div className="flex h-16 items-center justify-between px-6">
          <Brand tone="dark" />
          <button className="text-on-navy lg:hidden" aria-label="Close menu" onClick={() => setOpen(false)}>
            <X size={20} />
          </button>
        </div>
        <nav className="h-[calc(100vh-160px)] overflow-y-auto px-3 py-1">
          {visibleGroups.map((g) => (
            <div key={g.label} className="mb-3">
              <p className="px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-on-navy-muted">{g.label}</p>
              {g.items.map(([label, href, Icon]) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`relative mb-1 flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] font-medium transition hover:bg-navy-800 hover:text-white ${active ? "bg-navy-700 text-white before:absolute before:inset-y-1.5 before:left-0 before:w-1 before:rounded-full before:bg-accent" : "text-on-navy"}`}
                  >
                    <Icon size={18} className={active ? "text-accent" : ""} />
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="absolute bottom-0 left-0 right-0 border-t border-white/10 p-4">
          <div className="flex items-center gap-3 p-2">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-accent text-xs font-bold text-navy">{session.initials}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{session.name}</p>
              <p className="text-xs text-on-navy-muted">{session.role}</p>
            </div>
            <button onClick={logout} aria-label="Log out" title="Log out" className="rounded-lg p-2 text-on-navy hover:bg-navy-800 hover:text-white">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      <div className="lg:pl-[248px] print:pl-0">
        <a href="#workspace" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-3">Skip to workspace</a>
        <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between gap-3 border-b border-line bg-white/95 px-4 backdrop-blur lg:px-8 print:hidden">
          <button className="lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>
            <Menu size={22} />
          </button>
          <div className="relative min-w-0 flex-1 max-w-md">
            <div className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
              <Search size={16} />
              <input
                aria-label="Search trailers by unit, VIN or plate"
                onKeyDown={e => {
                  if (e.key === "Escape") setQuery("");
                  if (e.key === "Enter" && results.length) {
                    router.push(results.length === 1 ? `/trailers/${results[0].id}` : `/trailers?q=${encodeURIComponent(query)}`);
                    setQuery("");
                  }
                }}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search trailers, VIN or plate..."
                className="w-full bg-transparent outline-none"
              />
            </div>
            {query && (
              <div className="absolute top-[44px] z-50 w-full min-w-60 rounded-xl border bg-white p-2 shadow-xl">
                {results.length ? (
                  results.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        router.push(`/trailers/${t.id}`);
                        setQuery("");
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-accent-soft"
                    >
                      <div>
                        <p className="text-sm font-semibold">{t.unit}</p>
                        <p className="text-xs text-muted">
                          {t.make} · {t.plate}
                        </p>
                      </div>
                      <span className="text-xs text-muted">{t.status}</span>
                    </button>
                  ))
                ) : (
                  <p className="p-3 text-sm text-muted">No matching trailers</p>
                )}
              </div>
            )}
          </div>
          <div className="relative ml-auto flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold">{session.name}</p>
              <p className="text-xs text-muted">
                {settings.companyName} · {session.role}
              </p>
            </div>
            <button
              onClick={() => setProfileOpen(!profileOpen)}
              aria-label={`${session.initials} · Account menu`}
              className="grid h-9 w-9 place-items-center rounded-full bg-navy text-xs font-bold text-white ring-2 ring-accent"
            >
              {session.initials}
            </button>
            {profileOpen && (
              <div className="absolute right-0 top-12 w-60 rounded-lg border bg-white p-2 shadow-xl">
                <div className="px-3 py-2">
                  <p className="text-xs font-semibold">{session.email}</p>
                  <p className="mt-1 text-xs text-muted">
                    {settings.companyName} · {settings.location}
                  </p>
                </div>
                <button onClick={logout} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-danger-ink hover:bg-danger-soft">
                  <LogOut size={15} />
                  Logout
                </button>
              </div>
            )}
          </div>
        </header>
        <main id="workspace" className="mx-auto max-w-[1720px] p-4 sm:p-6 lg:px-8 print:p-0">{children}</main>
      </div>
    </div>
  );
}
