import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

export interface Expense {
  id: string;
  category_id: string | null;
  amount: number;
  description: string | null;
  expense_date: string;
  reference: string | null;
  is_paid: boolean;
  payment_method: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  category?: {
    id: string;
    name_en: string;
    is_recurring: boolean;
  };
}

export interface ExpenseFilters {
  startDate?: string;
  endDate?: string;
  categoryId?: string;
  isPaid?: boolean;
}

export const useExpenses = (filters?: ExpenseFilters) => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['expenses', filters],
    queryFn: async () => {
      let q = supabase
        .from('expenses')
        .select(`
          *,
          category:expense_categories(id, name_en, is_recurring)
        `)
        .order('expense_date', { ascending: false });

      if (filters?.startDate) {
        q = q.gte('expense_date', filters.startDate);
      }
      if (filters?.endDate) {
        q = q.lte('expense_date', filters.endDate);
      }
      if (filters?.categoryId) {
        q = q.eq('category_id', filters.categoryId);
      }
      if (filters?.isPaid !== undefined) {
        q = q.eq('is_paid', filters.isPaid);
      }

      const { data, error } = await q;
      if (error) throw error;
      return data as Expense[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async (expense: {
      category_id?: string;
      amount: number;
      description?: string;
      expense_date: string;
      reference?: string;
      is_paid?: boolean;
      payment_method?: string;
    }) => {
      const { data, error } = await supabase
        .from('expenses')
        .insert(expense)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['accounting-stats'] });
      toast({ title: 'Expense added successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, category, ...expense }: Partial<Expense> & { id: string }) => {
      const { error } = await supabase
        .from('expenses')
        .update(expense)
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['accounting-stats'] });
      toast({ title: 'Expense updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('expenses')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['accounting-stats'] });
      toast({ title: 'Expense deleted successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  return {
    expenses: query.data || [],
    isLoading: query.isLoading,
    error: query.error,
    createExpense: createMutation.mutateAsync,
    updateExpense: updateMutation.mutateAsync,
    deleteExpense: deleteMutation.mutateAsync,
    isCreating: createMutation.isPending,
    isUpdating: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
};
