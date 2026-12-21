import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

export interface ExpenseCategory {
  id: string;
  name_en: string;
  description: string | null;
  is_recurring: boolean;
  is_active: boolean;
  created_at: string;
}

const KEY = ['expense-categories'] as const;
const sortEC = (l: ExpenseCategory[]) =>
  [...l].sort((a, b) => a.name_en.localeCompare(b.name_en));

export const useExpenseCategories = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expense_categories')
        .select('*')
        .eq('is_active', true)
        .order('name_en');
      if (error) throw error;
      return data as ExpenseCategory[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async (category: Omit<ExpenseCategory, 'id' | 'created_at'>) => {
      const { data, error } = await supabase
        .from('expense_categories')
        .insert({ ...category, name: category.name_en } as any)
        .select()
        .single();
      if (error) throw error;
      return data as ExpenseCategory;
    },
    onMutate: async (category) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData<ExpenseCategory[]>(KEY);
      const optimistic: ExpenseCategory = {
        id: `optimistic-${Date.now()}`,
        created_at: new Date().toISOString(),
        ...category,
      } as ExpenseCategory;
      if (category.is_active) {
        queryClient.setQueryData<ExpenseCategory[]>(KEY, (old) =>
          old ? sortEC([...old, optimistic]) : old
        );
      }
      return { previous };
    },
    onError: (error, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(KEY, ctx.previous);
      toast({ title: 'Error', description: (error as Error).message, variant: 'destructive' });
    },
    onSuccess: () => toast({ title: 'Category created successfully' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...category }: Partial<ExpenseCategory> & { id: string }) => {
      const { error } = await supabase
        .from('expense_categories')
        .update(category)
        .eq('id', id);
      if (error) throw error;
    },
    onMutate: async ({ id, ...updates }) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData<ExpenseCategory[]>(KEY);
      queryClient.setQueryData<ExpenseCategory[]>(KEY, (old) => {
        if (!old) return old;
        return sortEC(
          old
            .map((c) => (c.id === id ? ({ ...c, ...updates } as ExpenseCategory) : c))
            .filter((c) => c.is_active)
        );
      });
      return { previous };
    },
    onError: (error, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(KEY, ctx.previous);
      toast({ title: 'Error', description: (error as Error).message, variant: 'destructive' });
    },
    onSuccess: () => toast({ title: 'Category updated successfully' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('expense_categories')
        .update({ is_active: false })
        .eq('id', id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData<ExpenseCategory[]>(KEY);
      queryClient.setQueryData<ExpenseCategory[]>(KEY, (old) =>
        old ? old.filter((c) => c.id !== id) : old
      );
      return { previous };
    },
    onError: (error, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(KEY, ctx.previous);
      toast({ title: 'Error', description: (error as Error).message, variant: 'destructive' });
    },
    onSuccess: () => toast({ title: 'Category deleted successfully' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  return {
    categories: query.data || [],
    isLoading: query.isLoading,
    error: query.error,
    createCategory: createMutation.mutateAsync,
    updateCategory: updateMutation.mutateAsync,
    deleteCategory: deleteMutation.mutateAsync,
    isCreating: createMutation.isPending,
    isUpdating: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
};
