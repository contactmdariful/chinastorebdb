import { useQuery } from '@tanstack/react-query';
import { CategoryType } from '@/types/database';
import { readActiveCategories, groupCategories } from '@/lib/categoryRead';
import { publicCatalogCache } from '@/lib/publicCatalogCache';

export const useCategories = (type?: CategoryType) => {
  return useQuery({
    queryKey: ['categories', type],
    queryFn: async () => {
      const categories = await readActiveCategories();
      return type ? categories.filter(c => c.type === type) : categories;
    },
    ...publicCatalogCache,
  });

};

export const useCategoriesByType = () => {
  return useQuery({
    queryKey: ['categories-grouped'],
    queryFn: async () => {
      return groupCategories(await readActiveCategories());
    },
    ...publicCatalogCache,
  });

};
