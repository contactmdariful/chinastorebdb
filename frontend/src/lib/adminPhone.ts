/**
 * Phone numbers in the admin panel.
 * The server keeps Bangladesh numbers as 8801XXXXXXXXX ("double eight" + 01…); older rows can be 01XXXXXXXXX.
 * Staff may type either form, with spaces, dashes, "+" or Bangla digits: all of them are valid.
 */
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Digits only, Bangla digits converted. */
const asciiDigits = (raw: string | null | undefined): string =>
  String(raw ?? '').replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d))).replace(/\D/g, '');

/** The 10 digits after the leading 0 (1XXXXXXXXX), or null when this is not a Bangladesh mobile number. */
export function bdLocalPart(raw: string | null | undefined): string | null {
  let d = asciiDigits(raw);
  if (d.startsWith('00880')) d = d.slice(2);
  if (d.startsWith('880')) d = d.slice(3);
  else if (d.startsWith('0')) d = d.slice(1);
  return /^1[3-9]\d{8}$/.test(d) ? d : null;
}

export const isValidBdPhone = (raw: string | null | undefined): boolean => bdLocalPart(raw) !== null;

/** 8801XXXXXXXXX — the form the server stores. Null when invalid. */
export const toServerPhone = (raw: string | null | undefined): string | null => {
  const l = bdLocalPart(raw);
  return l ? `880${l}` : null;
};

/** 01XXXXXXXXX — the form staff usually type and read. Null when invalid. */
export const toLocalPhone = (raw: string | null | undefined): string | null => {
  const l = bdLocalPart(raw);
  return l ? `0${l}` : null;
};

/**
 * What to store when staff save a phone field: the original text when it is the same number (nothing changes),
 * otherwise the server form. Null when the new text is not a valid number.
 */
export function phoneToSave(typed: string, original?: string | null): string | null {
  const next = toServerPhone(typed);
  if (!next) return null;
  if (original && toServerPhone(original) === next) return original;
  return next;
}

/** A piece to search saved phones with, matching both stored forms (8801… and 01…). Null when too short. */
export function phoneSearchPiece(term: string): string | null {
  let d = asciiDigits(term);
  if (d.startsWith('00880')) d = d.slice(2);
  if (d.startsWith('880')) d = d.slice(3);
  else if (d.startsWith('0')) d = d.slice(1);
  return d.length >= 3 ? d : null;
}
