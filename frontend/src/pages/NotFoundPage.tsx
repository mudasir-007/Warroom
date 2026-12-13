import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <div className="surface panel-body" style={{ maxWidth: 520 }}>
      <h1 style={{ marginTop: 0, fontSize: 18 }}>404 — Route Not Found</h1>
      <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
        The requested War Room view does not exist.
      </p>
      <Link to="/" className="btn btn-primary">
        <ArrowLeft size={14} aria-hidden="true" />
        Return to Command Center
      </Link>
    </div>
  );
}
