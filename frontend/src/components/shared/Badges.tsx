import type { IncidentStatus, Severity } from "../../types/incident";
import { cn } from "../../lib/format";

const SEVERITY_CLASS: Record<Severity, string> = {
  critical: "badge-critical",
  high: "badge-high",
  medium: "badge-medium",
  low: "badge-low",
};

export function SeverityBadge({ severity }: { severity: Severity | string }) {
  const normalized = (severity in SEVERITY_CLASS ? severity : "medium") as Severity;
  return (
    <span className={cn("badge", SEVERITY_CLASS[normalized])}>
      <span className={cn("status-dot", normalized === "critical" && "pulse")} aria-hidden="true" />
      {severity.toUpperCase()}
    </span>
  );
}

const STATUS_META: Record<string, { label: string; cls: string; pulse?: boolean }> = {
  queued: { label: "Queued", cls: "badge-medium", pulse: true },
  investigating: { label: "Investigating", cls: "badge-medium", pulse: true },
  awaiting_approval: { label: "Awaiting Approval", cls: "badge-high" },
  resolved: { label: "Resolved", cls: "badge-ok" },
  remediation_rejected: { label: "Rejected", cls: "badge-critical" },
  error: { label: "Error", cls: "badge-critical" },
};

export function StatusBadge({ status }: { status: IncidentStatus | string }) {
  const meta = STATUS_META[status] ?? { label: status, cls: "" };
  return (
    <span className={cn("badge", meta.cls)}>
      <span className={cn("status-dot", meta.pulse && "pulse")} aria-hidden="true" />
      {meta.label}
    </span>
  );
}
