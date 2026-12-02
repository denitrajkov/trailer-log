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
      tone: "bg-[#10243e] text-white",
    },
    {
      title: "Dispatcher / Safety",
      name: "Alex Rivera",
      desc: "Manage inspections and reports",
      icon: ClipboardList,
      tone: "bg-[#edf3f8] text-[#173954]",
    },
    {
      title: "Driver",
      name: "Jordan Smith",
      desc: "Scan, inspect, and sign",
      icon: Smartphone,
      tone: "bg-[#fff4df] text-[#a85f06]",
    },
  ];
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_.9fr]">
      <section className="hidden overflow-hidden bg-[#10243e] p-12 text-white lg:flex lg:flex-col">
        <Brand />
        <div className="my-auto max-w-xl">
          <div className="mb-6 h-px w-12 bg-[#f59e0b]" />
          <h1 className="text-5xl leading-[1.08] font-semibold tracking-tight">
            Every trailer.
            <br />
            Every handoff.
            <br />
            <span className="text-[#f59e0b]">Fully accounted for.</span>
          </h1>
          <p className="mt-6 max-w-md text-lg leading-8 text-[#bac6d1]">
            The fleet inspection platform built for fast, accountable trailer
            operations.
          </p>
        </div>
        <p className="text-xs text-[#7f94a7]">© 2026 TrailerLog, Inc.</p>
      </section>
      <section className="flex min-h-screen flex-col bg-[#fafafa] p-6 sm:p-12">
        <div className="lg:hidden">
          <Brand />
        </div>
        <div className="m-auto w-full max-w-[440px]">
          <p className="mb-2 text-sm font-semibold text-[#e58a13]">
            DEMO WORKSPACE
          </p>
          <h2 className="text-3xl font-semibold tracking-tight text-[#10243e]">
            Welcome back
          </h2>
          <p className="mt-2 text-[#75838d]">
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
                  className="group flex w-full items-center gap-4 rounded-xl border border-[#e3e7ea] bg-white p-4 text-left shadow-sm transition hover:border-[#cbd5dc] hover:shadow-md"
                >
                  <div
                    className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg ${role.tone}`}
                  >
                    <Icon size={20} />
                  </div>
                  <div className="flex-1">
                    <p className="font-semibold">Log in as {role.title}</p>
                    <p className="mt-0.5 text-sm text-[#84909a]">
                      {role.name} · {role.desc}
                    </p>
                  </div>
                  <ArrowRight
                    size={18}
                    className="text-[#a4adb4] transition group-hover:translate-x-1 group-hover:text-[#10243e]"
                  />
                </button>
              );
            })}
          </div>
          <p className="mt-8 text-center text-xs text-[#9aa3aa]">
            Demo data is stored locally in this browser.
          </p>
        </div>
      </section>
    </main>
  );
}
