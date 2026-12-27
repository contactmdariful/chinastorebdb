import { describe, expect, it } from 'vitest';
import { validFrom, validTo } from './redirects';

describe('redirect address checks', () => {
  it('accepts landing-page links, in any typed form', () => {
    expect(validFrom('/lp/old-stool')).toBe('/lp/old-stool');
    expect(validFrom('https://chinastorebdb.com/lp/old-stool/?utm=1')).toBe('/lp/old-stool');
    expect(validFrom('lp/summer')).toBe('/lp/summer');
    expect(validFrom('/product/old-stool')).toBeNull();
  });
  it('refuses addresses the server never answers', () => {
    expect(validFrom('/about')).toBeNull();
    expect(validFrom('/lp/')).toBeNull();
    expect(validFrom('/lp/a/b')).toBeNull();
  });
  it('allows a page of this site or a full link as the target, nothing else', () => {
    expect(validTo('/lp/new')).toBe(true);
    expect(validTo('https://example.com/shop')).toBe(true);
    expect(validTo('//evil.example')).toBe(false);
    expect(validTo('javascript:alert(1)')).toBe(false);
    expect(validTo('')).toBe(false);
  });
});
