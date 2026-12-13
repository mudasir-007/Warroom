import { Check, Copy, Download, FileText, MessageSquare } from "lucide-react";
import { useState } from "react";
import { SafeMarkdown } from "../../lib/markdown";

interface Props {
  incidentId: string;
  comms: string[];
  postmortem: string;
}

export function CommsAndPostmortem({ incidentId, comms, postmortem }: Props) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard unavailable in insecure context
    }
  };

  const downloadMarkdown = () => {
    const blob = new Blob([postmortem], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${incidentId}-postmortem.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <section className="surface" aria-label="Operator Communications">
        <div className="panel-header">
          <h2 className="panel-title">
            <MessageSquare size={14} aria-hidden="true" />
            Operator Comms
            <span className="badge mono">{comms.length}</span>
          </h2>
        </div>
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {comms.length === 0 ? (
            <div style={{ color: "var(--text-muted)", fontSize: 13 }}>No operator updates emitted yet.</div>
          ) : (
            comms.map((line, idx) => (
              <div
                key={idx}
                className="surface-elevated"
                style={{
                  padding: "8px 10px",
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 12.5 }}>{line}</span>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  onClick={() => void copyText(`comm-${idx}`, line)}
                  aria-label="Copy status update"
                  title="Copy status update"
                >
                  {copiedId === `comm-${idx}` ? <Check size={12} color="var(--status-ok)" /> : <Copy size={12} />}
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="surface" aria-label="Postmortem Document">
        <div className="panel-header">
          <h2 className="panel-title">
            <FileText size={14} aria-hidden="true" />
            Postmortem
          </h2>
          {postmortem && (
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void copyText("pm", postmortem)}
              >
                {copiedId === "pm" ? <Check size={12} color="var(--status-ok)" /> : <Copy size={12} />}
                {copiedId === "pm" ? "Copied" : "Copy"}
              </button>
              <button type="button" className="btn btn-sm" onClick={downloadMarkdown}>
                <Download size={12} aria-hidden="true" />
                .md
              </button>
            </div>
          )}
        </div>
        <div className="panel-body">
          {!postmortem ? (
            <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
              Postmortem markdown will render here once the investigation completes.
            </div>
          ) : (
            <SafeMarkdown content={postmortem} />
          )}
        </div>
      </section>
    </>
  );
}
