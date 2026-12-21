// Kept apart from bdDate.ts (which pulls in date-fns) so the storefront's first load stays small.
const BD_TIME_ZONE = 'Asia/Dhaka';

/** Makes toLocale*String show Bangladesh time unless a caller asks for another zone. Runs once at startup. */
export function applyBangladeshTimeForDisplay() {
  const P = Date.prototype as any;
  if (P.__bdTime) return;
  P.__bdTime = true;
  for (const name of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'] as const) {
    const original = P[name];
    P[name] = function (this: Date, locales?: string | string[], options?: Intl.DateTimeFormatOptions) {
      return original.call(this, locales, { ...options, timeZone: options?.timeZone ?? BD_TIME_ZONE });
    };
  }
}
