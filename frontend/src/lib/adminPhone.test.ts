import { describe, it, expect } from 'vitest';
import { isValidBdPhone, phoneSearchPiece, phoneToSave, toLocalPhone, toServerPhone } from './adminPhone';

describe('admin phone numbers', () => {
  it.each(['01712345678', '8801712345678', '+8801712345678', '+880 1712-345678', '008801712345678', '1712345678', '০১৭১২৩৪৫৬৭৮'])('accepts %s', (v) => {
    expect(isValidBdPhone(v)).toBe(true);
    expect(toServerPhone(v)).toBe('8801712345678');
    expect(toLocalPhone(v)).toBe('01712345678');
  });
  it.each(['', '0171234567', '017123456789', '8801212345678', '88017123456', 'abc'])('rejects %s', (v) => expect(isValidBdPhone(v)).toBe(false));
  it('keeps the stored text when the number did not change', () => {
    expect(phoneToSave('01712345678', '8801712345678')).toBe('8801712345678');
    expect(phoneToSave('8801712345678', '01712345678')).toBe('01712345678');
  });
  it('stores the server form for a new number and null for a bad one', () => {
    expect(phoneToSave('01898765432', '8801712345678')).toBe('8801898765432');
    expect(phoneToSave('0189', '8801712345678')).toBeNull();
  });
  it('search piece matches both stored forms', () => {
    expect(phoneSearchPiece('0171')).toBe('171');
    expect(phoneSearchPiece('88017123')).toBe('17123');
    expect(phoneSearchPiece('01')).toBeNull();
  });
});
