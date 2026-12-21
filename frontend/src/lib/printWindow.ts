/**
 * Opens a print window with the given HTML. Popup blockers allow it only from a click, so callers
 * open it first (openPrintWindow) and fill it after loading data (writePrintWindow).
 */
export function openPrintWindow(title: string): Window | null {
  const w = window.open('', '_blank');
  if (w) {
    w.document.write(`<!DOCTYPE html><html><head><title>${escapeHtml(title)}</title></head><body style="font-family:system-ui,sans-serif;padding:24px">Preparing…</body></html>`);
  }
  return w;
}

export function writePrintWindow(w: Window, html: string, opts: { autoPrint?: boolean; closeAfter?: boolean } = {}) {
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  if (opts.autoPrint !== false) {
    const go = () => {
      w.print();
      if (opts.closeAfter) w.close();
    };
    // Wait for images/fonts so barcodes and logos are on the page.
    if (w.document.readyState === 'complete') setTimeout(go, 300);
    else w.addEventListener('load', () => setTimeout(go, 300));
  }
}

export function escapeHtml(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}
