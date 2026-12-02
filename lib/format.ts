export const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** 1329 -> "22m 09s", 3725 -> "1h 02m 05s" */
export function fmtDuration(sec?: number) {
  if (sec === undefined) return "—";
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}h ${pad(m)}m ${pad(s)}s` : `${m}m ${pad(s)}s`;
}

export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
