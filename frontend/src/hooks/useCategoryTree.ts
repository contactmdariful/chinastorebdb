import { useQuery } from '@tanstack/react-query';
import { Category } from '@/types/database';
import { readActiveCategories, categoryTree } from '@/lib/categoryRead';
import { publicCatalogCache } from '@/lib/publicCatalogCache';

export interface CategoryTreeNode extends Category {
  children: CategoryTreeNode[];
}

export const useCategoryTree = () => {
  return useQuery({
    queryKey: ['category-tree'],
    queryFn: async () => {
      return categoryTree(await readActiveCategories()) as CategoryTreeNode[];
    },
    ...publicCatalogCache,
  });
};
