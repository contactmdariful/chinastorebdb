/** localStorage drafts for the product description editor (admin only). */
export const DESCRIPTION_AUTOSAVE_MS = 10_000;
const PREFIX = 'zb-description-draft:';

export interface DescriptionDraft {
  html: string;
  savedAt: number;
}

export const draftKey = (productKey: string) => `${PREFIX}${productKey || 'new'}`;

export function readDescriptionDraft(productKey: string): DescriptionDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(productKey));
    if (!raw) return null;
    const draft = JSON.parse(raw) as DescriptionDraft;
    return typeof draft?.html === 'string' && Number.isFinite(draft.savedAt) ? draft : null;
  } catch {
    return null;
  }
}

export function writeDescriptionDraft(productKey: string, html: string, now = Date.now()): void {
  try {
    localStorage.setItem(draftKey(productKey), JSON.stringify({ html, savedAt: now }));
  } catch { /* storage full or blocked: autosave is best-effort */ }
}

export function clearDescriptionDraft(productKey: string): void {
  try { localStorage.removeItem(draftKey(productKey)); } catch { /* ignore */ }
}
