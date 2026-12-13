import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Conflict409Error, warroomApi } from "../api/client";
import { RemediationPanel } from "../components/warroom/RemediationPanel";
import { NewIncidentForm } from "../components/warroom/NewIncidentModal";
import { computeScoreBreakdown } from "../lib/ranking";
import { validateIncidentForm } from "../lib/validation";
import { reduceWsMessage, useWarRoomStore } from "../stores/warroomStore";
import type { EvidenceCard, Hypothesis, IncidentState } from "../types/incident";

const baseState: IncidentState = {
  incident_id: "inc-test-1",
  title: "Payments 5xx spike",
  service: "payments",
  severity: "critical",
  selected_investigators: ["log_analyst", "metrics_analyst"],
  evidence: [],
  hypotheses: [],
  ranked_hypotheses: [],
  remediation: null,
  safety_approved: false,
  safety_violations: [],
  comms: [],
  postmortem: "",
  timeline: [],
};

describe("WebSocket incident reducer", () => {
  it("handles snapshot, incident_started, node_update, incident_completed, and remediation_decision", () => {
    let byId = reduceWsMessage(
      {},
      {
        type: "incident_started",
        incident_id: "inc-test-1",
        state: baseState,
      }
    );
    expect(byId["inc-test-1"].status).toBe("investigating");

    byId = reduceWsMessage(byId, {
      type: "node_update",
      incident_id: "inc-test-1",
      node: "triage",
      state: { ...baseState, comms: ["Triage done"] },
    });
    expect(byId["inc-test-1"].last_node).toBe("triage");
    expect(byId["inc-test-1"].state.comms).toEqual(["Triage done"]);

    byId = reduceWsMessage(byId, {
      type: "incident_completed",
      incident_id: "inc-test-1",
      state: { ...baseState, safety_approved: true },
    });
    expect(byId["inc-test-1"].status).toBe("awaiting_approval");

    byId = reduceWsMessage(byId, {
      type: "remediation_decision",
      incident_id: "inc-test-1",
      status: "resolved",
      decision: {
        approved: true,
        operator: "oncall-sre",
        note: "Rollback verified",
        decided_at: "2026-12-13T20:00:00Z",
      },
    });
    expect(byId["inc-test-1"].status).toBe("resolved");
    expect(byId["inc-test-1"].remediation_decision?.operator).toBe("oncall-sre");
  });
});

describe("Ranking score breakdown", () => {
  it("computes the exact deterministic formula and clamps to [0.05, 0.99]", () => {
    const evidence: EvidenceCard[] = [
      { id: "e1", source: "loki", service: "payments", timestamp: "", summary: "err", raw_ref: "", reliability: 0.9 },
      { id: "e2", source: "prometheus", service: "payments", timestamp: "", summary: "5xx", raw_ref: "", reliability: 0.95 },
      { id: "e3", source: "jaeger", service: "payments", timestamp: "", summary: "span", raw_ref: "", reliability: 0.85 },
    ];
    const hyp: Hypothesis = {
      id: "h1",
      root_cause: "Bad deploy",
      evidence_ids: ["e1", "e2", "e3"],
      confidence: 0.84,
      skeptic_objections: [],
      status: "ranked",
    };
    const breakdown = computeScoreBreakdown(hyp, evidence, hyp);
    // 0.84*0.6 + 0.9*0.4 + 0.08*3 - 0 = 0.504 + 0.36 + 0.24 = 1.104 -> clamped 0.99
    expect(breakdown.distinctSources).toHaveLength(3);
    expect(breakdown.sourceBonus).toBeCloseTo(0.24, 3);
    expect(breakdown.clampedFinal).toBe(0.99);

    const challenged: Hypothesis = {
      id: "h2",
      root_cause: "Weak guess",
      evidence_ids: [],
      confidence: 0.1,
      skeptic_objections: ["No evidence", "Unverified"],
      status: "challenged",
    };
    const lowBreakdown = computeScoreBreakdown(challenged, evidence, challenged);
    expect(lowBreakdown.objectionPenalty).toBeCloseTo(0.24, 3);
    expect(lowBreakdown.clampedFinal).toBe(0.05);
  });
});

describe("Incident form validation & presets", () => {
  it("enforces title length, service regex, and JSON object syntax", () => {
    const bad = validateIncidentForm({
      title: "Hi",
      service: "bad service!",
      severity: "critical",
      alertPayloadText: "[1, 2, 3]",
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors.title).toBeDefined();
    expect(bad.errors.service).toBeDefined();
    expect(bad.errors.alertPayload).toBeDefined();

    const good = validateIncidentForm({
      title: "Payments 5xx spike",
      service: "payments-v2",
      severity: "high",
      alertPayloadText: '{"metrics": {"error_rate_5xx": 0.5}}',
    });
    expect(good.valid).toBe(true);
    expect(good.parsedPayload).toEqual({ metrics: { error_rate_5xx: 0.5 } });
  });

  it("applies drill presets inside NewIncidentForm", async () => {
    const user = userEvent.setup();
    render(<NewIncidentForm onSuccess={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /DB Row Lock/i }));
    expect(screen.getByLabelText(/Incident Title/i)).toHaveValue(
      "Inventory checkout latency spike from row lock contention"
    );
    expect(screen.getByLabelText(/Service/i)).toHaveValue("inventory");
  });
});

describe("Safety gate and HTTP 409 Conflict flow", () => {
  it("disables Approve on policy-blocked remediation and surfaces 409 Conflict cleanly", async () => {
    const user = userEvent.setup();
    const decideSpy = vi
      .spyOn(warroomApi, "decideRemediation")
      .mockRejectedValueOnce(new Conflict409Error("Cannot approve remediation blocked by safety policy."));

    const res = await useWarRoomStore.getState().decideRemediation("inc-blocked", {
      approved: true,
      operator: "oncall-sre",
      note: "force",
    });
    expect(res.ok).toBe(false);
    expect(res.conflict409).toContain("blocked by safety policy");
    decideSpy.mockRestore();

    render(
      <RemediationPanel
        incidentId="inc-blocked"
        remediation={{
          action: "DROP TABLE payments;",
          risk: "high",
          blast_radius: "all_services",
          rollback_plan: "",
          requires_human_approval: true,
        }}
        safetyApproved={false}
        safetyViolations={["Action contains blocked destructive pattern: 'drop table'"]}
        decision={null}
      />
    );

    expect(screen.getByRole("button", { name: /Approve Remediation/i })).toBeDisabled();
    expect(screen.getByText(/Blocked by safety.yaml policy/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Reject$/i }));
    expect(screen.getByRole("dialog", { name: /Confirm remediation decision/i })).toBeInTheDocument();
  });
});
