"use client";
import { useState } from "react";
import type { BrakeReading, TireReading } from "@/lib/data/types";
import { brakeLevel, levelColor, levelInk, levelSolid, REPLACED_COLOR, REPLACED_INK, treadLevel, type DemoSettings } from "@/lib/data/settings";

/** Top-down trailer drawn vertically: FRONT at the top, REAR (doors) at the bottom, both axles near the rear. */
export function TrailerVerticalDiagram({
  tires,
  brakes,
  settings,
  hover,
  onHover,
}: {
  tires: TireReading[];
  brakes?: BrakeReading[];
  settings: DemoSettings;
  hover: string | null;
  onHover: (pos: string | null) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const axleY = { 1: 236, 2: 276 } as const;
  // x centre of each tire column; L = left side of the page, R = right
  const tireX = { L: { O: 24, I: 60 }, R: { I: 210, O: 246 } } as const;
  const brakeX = { L: 94, R: 176 } as const;
  const active = (pos: string) => hover === pos || selected === pos;
  const pointer = (pos: string) => ({
    onMouseEnter: () => onHover(pos),
    onMouseLeave: () => onHover(null),
    onClick: () => setSelected((s) => (s === pos ? null : pos)),
    style: { cursor: "pointer" as const },
  });

  const tireChip = (axle: 1 | 2, side: "L" | "R", io: "O" | "I") => {
    const pos = `${axle}${side}${io}`;
    const t = tires.find((x) => x.position === pos);
    const cx = tireX[side][io];
    const y = axleY[axle] - 15;
    const color = t ? (t.replaced ? REPLACED_COLOR : levelColor[treadLevel(t.tread, settings)]) : "#c3ccd2";
    const ink = t ? (t.replaced ? REPLACED_INK : levelInk[treadLevel(t.tread, settings)]) : "#5b6b7f";
    return (
      <g key={pos} {...pointer(pos)}>
        <title>{`Tire ${pos}${t ? `: ${t.tread}/32` : ""}`}</title>
        <rect x={cx - 16} y={y} width={32} height={30} rx={5} fill="#ffffff" />
        <rect x={cx - 16} y={y} width={32} height={30} rx={5} fill={color} fillOpacity={active(pos) ? 0.4 : 0.16} stroke={color} strokeWidth={active(pos) ? 3 : t?.replaced ? 2 : 1} />
        <text x={cx} y={y + 10} textAnchor="middle" fontSize="7" fill="#475569">
          {pos}
        </text>
        <text x={cx} y={y + 24} textAnchor="middle" fontSize="13" fontWeight="700" fill={ink}>
          {t ? t.tread : "—"}
        </text>
      </g>
    );
  };

  const brakeDot = (axle: 1 | 2, side: "L" | "R") => {
    const pos = `${axle}A${side}`;
    const b = brakes?.find((x) => x.position === pos);
    const fill = b ? (b.replaced ? "#7c3aed" : levelSolid[brakeLevel(b.lining, settings)]) : "#c3ccd2";
    return (
      <g key={pos} {...pointer(pos)}>
        <title>{`Brake ${pos}${b ? `: ${b.lining}/8` : ""}`}</title>
        <circle cx={brakeX[side]} cy={axleY[axle]} r={12} fill={fill} stroke={active(pos) ? "#0f172a" : "none"} strokeWidth={3} />
        <text x={brakeX[side]} y={axleY[axle] + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff">
          {b ? `${b.lining}/8` : "—"}
        </text>
      </g>
    );
  };

  const sel = selected
    ? selected.includes("A")
      ? { title: `Brake ${selected}`, text: `${brakes?.find((b) => b.position === selected)?.lining ?? "—"}/8` }
      : { title: `Tire ${selected}`, text: (tires.find((t) => t.position === selected)?.history ?? []).map((h) => `${h}/32`).join(" → ") || "No history" }
    : null;

  return (
    <div className="relative mx-auto w-full max-w-[270px]">
      <svg viewBox="0 0 270 336" role="img" aria-label="Trailer diagram, top view, with tires and brakes" className="h-auto max-h-[320px] w-full">
        <rect x={80} y={22} width={110} height={308} rx={14} fill="#f4f6fa" stroke="#c3ccd2" strokeWidth={1.5} />
        <text x={135} y={44} textAnchor="middle" fontSize="13" fontWeight="700" fill="#334155">
          FRONT
        </text>
        <text x={135} y={318} textAnchor="middle" fontSize="13" fontWeight="700" fill="#334155">
          REAR
        </text>
        <text x={42} y={207} textAnchor="middle" fontSize="13" fontWeight="700" fill="#334155">
          LEFT
        </text>
        <text x={228} y={207} textAnchor="middle" fontSize="13" fontWeight="700" fill="#334155">
          RIGHT
        </text>
        {([1, 2] as const).map((a) => (
          <g key={a}>
            <line x1={8} x2={262} y1={axleY[a]} y2={axleY[a]} stroke="#9aa7b4" strokeWidth={2} strokeDasharray="4 3" />
            <rect x={107} y={axleY[a] - 17} width={56} height={13} rx={2} fill="#ffffff" />
            <text x={135} y={axleY[a] - 7} textAnchor="middle" fontSize="10" fontWeight="700" fill="#334155">
              AXLE {a}
            </text>
          </g>
        ))}
        {([1, 2] as const).flatMap((a) => [tireChip(a, "L", "O"), tireChip(a, "L", "I"), tireChip(a, "R", "I"), tireChip(a, "R", "O"), brakeDot(a, "L"), brakeDot(a, "R")])}
      </svg>
      {sel && (
        <p className="mt-1 rounded-md border bg-white px-2 py-1 text-center text-xs shadow-sm">
          <b>{sel.title}</b> · {sel.text}
        </p>
      )}
    </div>
  );
}
