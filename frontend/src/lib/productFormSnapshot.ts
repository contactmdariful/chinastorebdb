/** Unsaved-change detection for the admin product editor page. */
export type FormSnapshotInput = {
  form: Record<string, unknown>;
  simpleStock: string;
  variants: Array<{ sizeId: string | null; colorId: string | null; stock: number; imageUrl: string | null; price?: number | null; comparePrice?: number | null; weightG?: number | null }>;
  specs: Array<{ spec_key: string; spec_value: string }>;
  categories: string[];
  images: Array<{ url: string; alt: string }>;
};

/** Normalised form state, used to detect unsaved changes. */
export function productFormSnapshot(input: FormSnapshotInput): string {
  return JSON.stringify({
    ...input,
    // VariantMatrix may re-emit the same variants in another order.
    variants: input.variants.map((v) => [v.sizeId || '', v.colorId || '', Number(v.stock) || 0, v.imageUrl || null,
      v.price == null ? null : Number(v.price), v.comparePrice == null ? null : Number(v.comparePrice), v.weightG == null ? null : Number(v.weightG)])
      .sort((a, b) => `${a[1]}|${a[0]}`.localeCompare(`${b[1]}|${b[0]}`)),
    categories: [...input.categories].sort(),
  });
}
