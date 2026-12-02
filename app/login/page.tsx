"use client";
import { useRouter } from "next/navigation";
import { Brand } from "@/components/brand";
import {
  ArrowRight,
  ShieldCheck,
  ClipboardList,
  Smartphone,
} from "lucide-react";
import { setSession } from "@/lib/data/session";
import { audit } from "@/lib/data/actions";
import { data } from "@/lib/data/storage";
import { getSessionOrNull } from "@/lib/data/session";
import { useEffect } from "react";

export default function LoginPage() {
  const router = useRouter();
  useEffect(() => {
    if (getSessionOrNull()) router.replace("/dashboard");
  }, [router]);
  const roles = [
    {
      title: "Admin",
      name: "Morgan Blake",
      desc: "Full fleet and account access",
      icon: ShieldCheck,
      tone: "bg-navy text-white",
    },
    {
      title: "Dispatcher / Safety",
      name: "Alex Rivera",
      desc: "Manage inspections and reports",
      icon: ClipboardList,
      tone: "bg-tint text-navy",
    },
    {
      title: "Driver",
      name: "Jordan Smith",
      desc: "Scan, inspect, and sign",
      icon: Smartphone,
      tone: "bg-warn-soft text-warn-ink",
    },
  ];
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_.9fr]">
      <section className="hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col">
        <Brand tone="dark" />
        <div className="my-auto max-w-xl">
          <div className="mb-6 h-px w-12 bg-accent" />
          <h1 className="text-5xl leading-[1.08] font-semibold tracking-tight">
            Every trailer.
            <br />
            Every handoff.
            <br />
            <span className="text-accent">Fully accounted for.</span>
          </h1>
          <p className="mt-6 max-w-md text-lg leading-8 text-on-navy">
            The fleet inspection platform built for fast, accountable trailer
            operations.
          </p>
        </div>
        <p className="text-xs text-on-navy-muted">© 2026 TrailerLog, Inc.</p>
      </section>
      <section className="flex min-h-screen flex-col bg-canvas p-6 sm:p-12">
        <div className="lg:hidden">
          <Brand />
        </div>
        <div className="m-auto w-full max-w-[440px]">
          <p className="mb-2 text-sm font-semibold text-link">
            DEMO WORKSPACE
          </p>
          <h2 className="text-3xl font-semibold tracking-tight text-navy">
            Welcome back
          </h2>
          <p className="mt-2 text-muted">
            Choose a role to enter the demo workspace.
          </p>
          <div className="mt-8 space-y-3">
            {roles.map((role) => {
              const Icon = role.icon;
              return (
                <button
                  key={role.title}
                  onClick={() => {
                    const user = data.users().find((u) => u.role === role.title) ?? data.users()[0];
                    if (!user) return;
                    setSession(user);
                    audit("Logged in", `${user.name} · ${user.role}`);
                    router.push("/dashboard");
                  }}
                  className="group flex w-full items-center gap-4 rounded-xl border border-line bg-white p-4 text-left shadow-sm transition hover:border-line hover:shadow-md"
                >
                  <div
                    className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg ${role.tone}`}
                  >
                    <Icon size={20} />
                  </div>
                  <div className="flex-1">
                    <p className="font-semibold">Log in as {role.title}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {role.name} · {role.desc}
                    </p>
                  </div>
                  <ArrowRight
                    size={18}
                    className="text-muted transition group-hover:translate-x-1 group-hover:text-navy"
                  />
                </button>
              );
            })}
          </div>
          <p className="mt-8 text-center text-xs text-muted">
            Demo data is stored locally in this browser.
          </p>
        </div>
      </section>
    </main>
  );
}
