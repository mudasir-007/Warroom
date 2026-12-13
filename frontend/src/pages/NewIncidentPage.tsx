import { useNavigate } from "react-router-dom";
import { NewIncidentForm } from "../components/warroom/NewIncidentModal";

export default function NewIncidentPage() {
  const navigate = useNavigate();

  return (
    <div style={{ maxWidth: 680 }}>
      <h1 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 600 }}>New Incident Investigation</h1>
      <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-secondary)" }}>
        Trigger a simulated drill or dispatch a live telemetry investigation against the 14-agent LangGraph pipeline.
      </p>
      <div className="surface panel-body">
        <NewIncidentForm onSuccess={(id) => navigate(`/incidents/${id}`)} onCancel={() => navigate("/")} />
      </div>
    </div>
  );
}
