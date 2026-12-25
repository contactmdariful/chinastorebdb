import { describe, expect, it } from 'vitest';
import { isUuid, orderPath } from './adminPaths';
import { productEditPath } from './adminProductDetail';

describe('readable admin addresses', () => {
  it('orders by number, incomplete ones by id', () => {
    expect(orderPath({ id: '25cb0217-ec77-421f-a35a-e5f5c76ed404', order_number: '514' })).toBe('/admin/orders/514');
    expect(orderPath({ id: '25cb0217-ec77-421f-a35a-e5f5c76ed404', order_number: null })).toBe('/admin/orders/25cb0217-ec77-421f-a35a-e5f5c76ed404');
  });
  it('products by slug', () => expect(productEditPath('shoe-rack')).toBe('/admin/products/shoe-rack/edit'));
  it('tells ids from numbers and slugs', () => {
    expect(isUuid('25cb0217-ec77-421f-a35a-e5f5c76ed404')).toBe(true);
    expect(isUuid('514')).toBe(false);
    expect(isUuid('shoe-rack')).toBe(false);
  });
});
