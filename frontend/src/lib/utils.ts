import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const PRODUCTION_ORIGIN = "https://chinastorebdb.com";

const SANDBOX_HOST_PATTERNS = [
  /\.lovableproject\.com$/i,
  /^id-preview--.*\.lovable\.app$/i,
  /^localhost$/i,
  /^127\.0\.0\.1$/,
];

/**
 * Returns the canonical public origin for building shareable links (e.g. invoice URLs).
 * Avoids leaking sandbox/preview hostnames into customer-facing messages.
 */
export function getPublicOrigin(): string {
  if (typeof window === "undefined") return PRODUCTION_ORIGIN;
  const host = window.location.hostname;
  if (SANDBOX_HOST_PATTERNS.some((re) => re.test(host))) {
    return PRODUCTION_ORIGIN;
  }
  return window.location.origin;
}
