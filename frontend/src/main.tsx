import { mountApplication } from "./lib/mountApplication";
import App, { preloadRouteForPath } from "./App.tsx";
import "./index.css";
import { applyBangladeshTimeForDisplay } from "./lib/bdDisplayTime";
import { captureCouponFromUrl } from "./lib/coupon";
import { captureVisit, watchContactClicks } from "./lib/orderSource";
import { prepareSnapshotHandoff } from "./lib/snapshotHandoff";

applyBangladeshTimeForDisplay();
try { if (!location.pathname.startsWith('/admin')) captureVisit(); } catch { /* never blocks the page */ }
watchContactClicks((body) => {
  void import("./integrations/supabase/client").then(({ supabase }) => supabase.functions.invoke('ad-report', { body })).catch(() => {});
});
captureCouponFromUrl();

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Application root is missing");
const root = rootEl;

// Keep the prerendered snapshot on screen until the client's first commit can
// show the same page (bounded wait; nothing is awaited without a snapshot).
prepareSnapshotHandoff({ root, preloadRoute: preloadRouteForPath })
  .catch(() => undefined)
  .then(() => mountApplication(root, <App />));
