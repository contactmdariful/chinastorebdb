import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PRODUCT_DETAIL_SELECT } from './productDetailQuery';

// Laravel's /product/{slug} page embeds the product for the app; it must ask for exactly the app's columns.
describe('server-rendered product page', () => {
  it('reads the same columns as the app', () => {
    const php = readFileSync(resolve(__dirname, '../../../backend/app/Http/Controllers/ProductPageController.php'), 'utf8');
    const server = /public const SELECT = '([^']+)';/.exec(php)?.[1] ?? '';
    const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
    expect(norm(server)).toBe(norm(PRODUCT_DETAIL_SELECT));
  });
});
