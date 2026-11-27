import { Badge } from "@/components/ui/badge";

export type AssistantModeValue = "clarify" | "partial" | "full";

export const ASSISTANT_MODE_LABEL: Record<AssistantModeValue, string> = {
  clarify: "Clarify",
  partial: "Partial",
  full: "Full",
};

/** How the assistant answered one turn. Renders nothing for turns stored before the gate. */
export function ModeBadge({ mode }: { mode: AssistantModeValue | null | undefined }) {
  if (!mode) return null;
  return (
    <Badge variant="outline" title={`Assistant mode: ${ASSISTANT_MODE_LABEL[mode]}`}>
      {ASSISTANT_MODE_LABEL[mode]}
    </Badge>
  );
}
