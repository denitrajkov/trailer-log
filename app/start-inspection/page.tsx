import { Shell } from "@/components/shell";
import { HandoffWizard } from "@/components/handoff-wizard";

export default function StartInspectionPage() {
  return (
    <Shell>
      <h1 className="mb-6 text-[28px] font-semibold text-[#10243e]">
        Start inspection
      </h1>
      <HandoffWizard mode="Start inspection" />
    </Shell>
  );
}
