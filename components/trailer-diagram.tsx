"use client";
import type { BrakeReading, TireReading } from "@/lib/data/types";
import { brakeLevel, levelColor, treadLevel, type DemoSettings } from "@/lib/data/settings";

/** Top-down trailer: tires (tread /32) and brakes (lining /8) per axle, coloured by the Settings thresholds. */
export function TrailerDiagram({ tires, brakes, settings }: { tires: TireReading[]; brakes?: BrakeReading[]; settings: DemoSettings }) {
  const axleX = { 1: 330, 2: 410 } as const;
  const tire = (pos: string) => tires.find((t) => t.position === pos);
  const brake = (pos: string) => brakes?.find((b) => b.position === pos);
  const tireBox = (axle: 1 | 2, side: "R" | "L", io: "O" | "I") => {
    const pos = `${axle}${side}${io}`;
    const t = tire(pos);
    const y = side === "R" ? (io === "O" ? 2 : 27) : io === "I" ? 143 : 168;
    const color = t ? levelColor[treadLevel(t.tread, settings)] : "#c3ccd2";
    return (
      <g key={pos}>
        <rect x={axleX[axle] - 20} y={y} width={40} height={21} rx={4} fill={color} opacity={0.15} stroke={color} />
        <text x={axleX[axle]} y={y + 9} textAnchor="middle" fontSize="8" fill="#52616b">
          {pos}
        </text>
        <text x={axleX[axle]} y={y + 18} textAnchor="middle" fontSize="9" fontWeight="700" fill={color}>
          {t ? `${t.tread}/32` : "—"}
        </text>
      </g>
    );
  };
  const brakeDot = (axle: 1 | 2, side: "R" | "L") => {
    const pos = `${axle}A${side}`;
    const b = brake(pos);
    const color = b ? levelColor[brakeLevel(b.lining, settings)] : "#c3ccd2";
    const cy = side === "R" ? 58 : 132;
    return (
      <g key={pos}>
        <circle cx={axleX[axle]} cy={cy} r={11} fill={color} />
        <text x={axleX[axle]} y={cy + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff">
          {b ? `${b.lining}/8` : "—"}
        </text>
        <text x={axleX[axle] + 24} y={cy + 3} fontSize="8" fill="#52616b">
          {pos}
        </text>
      </g>
    );
  };
  return (
    <svg viewBox="0 0 520 192" role="img" aria-label="Trailer diagram with tires and brakes" className="h-auto w-full max-w-xl">
      <rect x={20} y={70} width={470} height={52} rx={8} fill="#f3f6f8" stroke="#c3ccd2" />
      <text x={40} y={101} fontSize="11" fill="#87949d">
        FRONT
      </text>
      <text x={455} y={101} fontSize="11" fill="#87949d">
        REAR
      </text>
      <line x1={axleX[1]} x2={axleX[1]} y1={46} y2={146} stroke="#c3ccd2" strokeDasharray="3 3" />
      <line x1={axleX[2]} x2={axleX[2]} y1={46} y2={146} stroke="#c3ccd2" strokeDasharray="3 3" />
      <text x={axleX[1]} y={98} textAnchor="middle" fontSize="9" fill="#87949d">
        AXLE 1
      </text>
      <text x={axleX[2]} y={98} textAnchor="middle" fontSize="9" fill="#87949d">
        AXLE 2
      </text>
      <text x={4} y={14} fontSize="9" fill="#87949d">
        RIGHT
      </text>
      <text x={4} y={186} fontSize="9" fill="#87949d">
        LEFT
      </text>
      {([1, 2] as const).flatMap((a) => [tireBox(a, "R", "O"), tireBox(a, "R", "I"), tireBox(a, "L", "I"), tireBox(a, "L", "O"), brakeDot(a, "R"), brakeDot(a, "L")])}
    </svg>
  );
}
