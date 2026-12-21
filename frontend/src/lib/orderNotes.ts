/**
 * Order notes can hold abandoned-checkout recovery metadata (JSON with cart_data).
 * That metadata must never reach customers, invoices, exports or courier instructions.
 */
export function isRecoveryMetadata(notes: string | null | undefined): boolean {
  if (!notes) return false;
  const t = notes.trim();
  if (!t.startsWith("{")) return false;
  try {
    const p = JSON.parse(t);
    return !!p && typeof p === "object" && ("cart_data" in p || p.source === "abandoned_checkout");
  } catch {
    return false;
  }
}

/** Customer-visible note text, or null when the note is only recovery metadata. */
export function customerNote(notes: string | null | undefined): string | null {
  if (!notes) return null;
  if (isRecoveryMetadata(notes)) {
    try {
      const p = JSON.parse(notes);
      const n = typeof p.customer_note === "string" ? p.customer_note.trim() : "";
      return n || null;
    } catch {
      return null;
    }
  }
  const t = notes.trim();
  return t || null;
}
