import { noteBackendResponse } from '@/lib/adminFreshness';
// Where the self-hosted Laravel backend lives. It answers the same URLs as Supabase did
// (/auth/v1, /rest/v1, /storage/v1, /functions/v1), so the rest of the app is unchanged.
//
// VITE_SUPABASE_URL can point at another origin (e.g. a staging API). When it is empty the
// site talks to the domain it is served from — the normal cPanel setup, where the React
// build and Laravel share one domain.
const fromEnv = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');

export const BACKEND_URL: string =
  fromEnv || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost');

/** Public "anon" key. The Laravel backend does not need one, but supabase-js requires a value. */
export const BACKEND_PUBLIC_KEY: string =
  ((import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? '').trim() || 'public-anon-key';

/**
 * supabase-js uploads a Blob in a multipart field with an empty name (""). PHP drops fields
 * with an empty name, so Laravel would never see the file. Rename that field to "file" before
 * the request leaves the browser; everything else passes through untouched.
 */
export const backendFetch: typeof fetch = (input, init) => {
  const body = init?.body;
  let req: Promise<Response>;
  if (typeof FormData !== 'undefined' && body instanceof FormData && body.has('')) {
    const fixed = new FormData();
    body.forEach((value, key) => fixed.append(key === '' ? 'file' : key, value));
    req = fetch(input, { ...init, body: fixed });
  } else {
    req = fetch(input, init);
  }
  // Admin: a saved change refreshes the data on screen (no browser reload needed).
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET');
  return req.then((res) => { noteBackendResponse(url, method, res.ok); return res; });
};
