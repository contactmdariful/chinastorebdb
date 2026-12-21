import { expect, it } from 'vitest';
import { PUBLIC_IMAGE_CACHE_CONTROL } from './publicImageCache';

it('sets a one-year cache lifetime for unique-path public uploads', () => {
  expect(PUBLIC_IMAGE_CACHE_CONTROL).toBe('31536000');
});