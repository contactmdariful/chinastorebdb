/** English letters and digits only; a Bangla-only name gives ''. */
export const slugify = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

/**
 * Slug to save. Never '': the server reads an empty string as NULL, and slug columns are NOT NULL,
 * so a Bangla-only name gets a generated one.
 */
export const slugOr = (name: string, prefix: string) =>
  slugify(name) || `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
