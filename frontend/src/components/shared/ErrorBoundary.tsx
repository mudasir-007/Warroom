import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || "Unexpected rendering failure" };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("WarRoom ErrorBoundary caught:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="page-container">
          <div className="surface panel-body" role="alert">
            <h1 style={{ marginTop: 0, fontSize: 18 }}>Console Rendering Error</h1>
            <p className="mono" style={{ color: "var(--sev-critical-text)", fontSize: 13 }}>
              {this.state.message}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                this.setState({ hasError: false, message: "" });
                window.location.assign("/");
              }}
            >
              Return to Command Center
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
