"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export function ToastHost() {
  const [toast, setToast] = useState<{
    message: string;
    tone: "success" | "error" | "info";
  } | null>(null);
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      setToast(detail);
      setTimeout(() => setToast(null), 3500);
    };
    window.addEventListener("trailerlog-toast", handler);
    return () => window.removeEventListener("trailerlog-toast", handler);
  }, []);
  if (!toast) return null;
  const Icon =
    toast.tone === "error"
      ? AlertCircle
      : toast.tone === "info"
        ? Info
        : CheckCircle2;
  return (
    <div className="fixed bottom-5 right-5 z-[100] flex max-w-sm items-start gap-3 rounded-xl border border-[#dde3e7] bg-white p-4 shadow-xl">
      <Icon
        size={20}
        className={
          toast.tone === "error"
            ? "text-red-600"
            : toast.tone === "info"
              ? "text-blue-600"
              : "text-green-600"
        }
      />
      <p className="flex-1 text-sm font-medium">{toast.message}</p>
      <button onClick={() => setToast(null)}>
        <X size={16} />
      </button>
    </div>
  );
}
