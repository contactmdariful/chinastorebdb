/** Which landing page the visitor is on: /lp/<slug>, or "/" showing the page chosen in the admin. */
let homeSlug: string | null = null;

export const setHomeLandingSlug = (slug: string | null) => { homeSlug = slug; };

export function currentLandingSlug(path?: string): string | null {
  try {
    const at = path ?? window.location.pathname;
    return at.match(/^\/lp\/([a-z0-9][a-z0-9-]*)\/?$/)?.[1] || (at === '/' ? homeSlug : null);
  } catch { return null; }
}
