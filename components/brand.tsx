import { Truck } from "lucide-react";
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#f59e0b] text-[#10243e] shadow-sm">
        <Truck size={21} strokeWidth={2.4} />
      </div>
      {!compact && (
        <span className="text-[18px] font-bold tracking-tight text-[#10243e]">
          Trailer<span className="text-[#e58a13]">Log</span>
        </span>
      )}
    </div>
  );
}
