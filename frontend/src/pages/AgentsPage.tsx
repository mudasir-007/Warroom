import { Bot } from "lucide-react";
import { AGENT_ROSTER } from "../data/agents";

export default function AgentsPage() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>14-Agent LangGraph Roster</h1>
        <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
          Strict separation of LLM-optional reasoning (`triage`, `hypothesis_generator`) and deterministic investigators & policy gates.
        </p>
      </div>

      {/* Pipeline Summary Diagram */}
      <section className="surface">
        <div className="panel-header">
          <h2 className="panel-title">
            <Bot size={14} aria-hidden="true" />
            Execution Topology (Fan-Out / Fan-In)
          </h2>
        </div>
        <div className="panel-body">
          <pre
            className="mono"
            style={{
              margin: 0,
              fontSize: 12,
              lineHeight: 1.55,
              padding: 12,
              borderRadius: "var(--radius-sm)",
              background: "var(--bg-canvas)",
              border: "1px solid var(--border-subtle)",
              overflowX: "auto",
            }}
          >
{`START -> triage
         ├──[parallel]──> log_analyst | metrics_analyst | trace_analyst | deploy_inspector | past_incident_retriever | runbook_retriever
         └──[fan-in]────> hypothesis_generator -> skeptic -> ranker -> remediation_planner -> safety_checker
                                                                                                   ├──> communicator -> END
                                                                                                   └──> postmortem_writer -> END`}
          </pre>
        </div>
      </section>

      {/* Roster Table */}
      <section className="surface">
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Agent</th>
                <th>Stage</th>
                <th>Reads</th>
                <th>Produces</th>
                <th>Execution</th>
              </tr>
            </thead>
            <tbody>
              {AGENT_ROSTER.map((agent, idx) => (
                <tr key={agent.id} style={{ cursor: "default" }}>
                  <td className="mono" style={{ color: "var(--text-muted)" }}>
                    {idx + 1}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{agent.name}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      {agent.id}
                    </div>
                  </td>
                  <td>
                    <span className="badge">{agent.stage}</span>
                  </td>
                  <td style={{ fontSize: 12.5 }}>{agent.reads}</td>
                  <td style={{ fontSize: 12.5 }}>{agent.produces}</td>
                  <td>
                    <span className={`badge ${agent.llmMode === "LLM-optional" ? "badge-medium" : "badge-ok"}`}>
                      {agent.llmMode}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
