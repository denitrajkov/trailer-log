import { Shell } from "@/components/shell";
import { HandoffWizard } from "@/components/handoff-wizard";

export default function StartInspectionPage() {
  return (
    <Shell>
      <div className="mx-auto max-w-[1400px]">
      <h1 className="mb-3 text-[28px] font-bold text-navy">
        Check-out
      </h1>
      <HandoffWizard mode="Check-out" />
      </div>
    </Shell>
  );
}
