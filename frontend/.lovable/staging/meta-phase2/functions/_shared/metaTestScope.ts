/** Internal-only proof produced by a reviewed test adapter, never copied from request JSON.
 * The adapter must authenticate the tester, validate the exact preview origin (or
 * scoped explicit test permission), and use synthetic fixtures with no real order.
 */
export interface VerifiedMetaTestScope {
  test: true;
  source: 'preview' | 'explicit-test';
  synthetic: true;
  realOrder: false;
}

export function permitsMetaTest(scope: VerifiedMetaTestScope | undefined): boolean {
  return scope?.test === true && scope.synthetic === true && scope.realOrder === false &&
    (scope.source === 'preview' || scope.source === 'explicit-test');
}