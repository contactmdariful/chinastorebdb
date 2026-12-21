import { Component, type ErrorInfo, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { QueryClientContext } from "@tanstack/react-query";
import { useContext } from "react";
import { isChunkLoadError } from "@/lib/chunkLoadError";

const CHUNK_RELOAD_KEY = "error-boundary-reload-at";


interface Props { children: ReactNode; resetKey?: string; phone?: string | null }
interface State { error: Error | null }

/**
 * Catches render errors so one broken section or page never blanks the whole site.
 * Without it, any thrown render error unmounted the entire React tree (white screen).
 * A stale-deploy chunk error reloads the page once (max once per 30 s); anything else
 * shows a small recovery screen. Navigating to another route clears the error.
 */
class ErrorBoundaryCore extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("APP_RENDER_E01", error?.message, info?.componentStack?.slice(0, 500));
    if (isChunkLoadError(error)) {
      try {
        const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
        if (Date.now() - last > 30_000) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
          window.location.reload();
        }
      } catch { /* storage blocked: show the recovery screen */ }
    }
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" data-app-render-error="" style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ maxWidth: 360, textAlign: "center", fontFamily: "inherit" }}>
          <h1 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>দুঃখিত, পেজটি লোড হয়নি</h1>
          <p style={{ fontSize: 14, opacity: 0.75, marginBottom: 20 }}>একটু পরে আবার চেষ্টা করুন।</p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
            <button type="button" onClick={() => window.location.reload()}
              style={{ padding: "10px 18px", borderRadius: 8, background: "#7C3AED", color: "#fff", border: 0, fontSize: 14 }}>
              আবার চেষ্টা করুন
            </button>
            <a href="/" style={{ padding: "10px 18px", borderRadius: 8, border: "1px solid #ddd", fontSize: 14, color: "inherit", textDecoration: "none" }}>
              হোমপেজ
            </a>
          </div>
          {this.props.phone && (
            <p style={{ fontSize: 15, marginTop: 20 }}>
              অর্ডার করতে কল করুন:{" "}
              <a href={`tel:${this.props.phone.replace(/[^0-9+]/g, "")}`} style={{ fontWeight: 700, color: "#7C3AED" }}>{this.props.phone}</a>
            </p>
          )}
        </div>
      </div>
    );
  }
}

/** Route-aware wrapper: must render inside <BrowserRouter>. */
export default function AppErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  // Phone from the footer settings already in the cache (no request of its own: this must never fail).
  const qc = useContext(QueryClientContext); // undefined outside a provider (tests)
  let phone: string | null = null;
  try {
    phone = qc?.getQueryData<{ contact_phone?: string | null }>(['footer-settings'])?.contact_phone || null;
  } catch { /* no cache: no phone line */ }
  return <ErrorBoundaryCore resetKey={pathname} phone={phone}>{children}</ErrorBoundaryCore>;
}
