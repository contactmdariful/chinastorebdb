export const ORDER_CHUNK_SIZE = 50;

export function orderChunkRange(page: number) {
  const from = page * ORDER_CHUNK_SIZE;
  return { from, to: from + ORDER_CHUNK_SIZE - 1 };
}

export function nextOrderChunk(lastPage: readonly unknown[], pages: readonly unknown[][]) {
  return lastPage.length === ORDER_CHUNK_SIZE ? pages.length : undefined;
}

export function orderDisplayPage<T>(orders: readonly T[], page: number): T[] {
  return orders.slice(page * ORDER_CHUNK_SIZE, (page + 1) * ORDER_CHUNK_SIZE);
}