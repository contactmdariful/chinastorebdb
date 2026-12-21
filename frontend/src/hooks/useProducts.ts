import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { productDetailQuery } from '@/lib/productDetailQuery';
import { publicCatalogCache } from '@/lib/publicCatalogCache';
import { fetchProductListing, fetchProductPage, fetchProductPriceBounds, type ListingFilters } from '@/lib/productListing';

export const useProducts = (filters?: {
  categorySlug?: string;
  featured?: boolean;
  limit?: number;
}) => {
  return useQuery({
    queryKey: ['products', filters],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      return fetchProductListing(filters);
    },
    ...publicCatalogCache,
  });
};

export const useProductPage = (filters: ListingFilters, page: number) => useQuery({
  queryKey: ['products-paged', filters, page],
  queryFn: ({ signal }) => fetchProductPage(filters, page, signal),
  ...publicCatalogCache,
  // Never carry a different category/search/page's products as placeholders.
  refetchOnWindowFocus: false,
});

export const useProductPriceBounds = () => useQuery({
  queryKey: ['products-price-bounds'],
  queryFn: fetchProductPriceBounds,
  ...publicCatalogCache,
});

export const useProduct = (slug: string) => {
  return useQuery({
    ...productDetailQuery(slug),
    enabled: !!slug,
    // Reuse a freshly completed hover/touch prefetch. Persisted entries and
    // prerenders still refresh through queryPersist/storefrontRevision.
    // Never show the previous slug's product as placeholder on navigation.
    refetchOnMount: false,
  });
};
