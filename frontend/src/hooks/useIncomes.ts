import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

export interface Income {
  id: string;
  category_id: string | null;
  amount: number;
  description: string | null;
  income_date: string;
  reference: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  category?: {
    id: string;
    name_en: string;
  };
}

export interface IncomeFilters {
  startDate?: string;
  endDate?: string;
  categoryId?: string;
}

export const useIncomes = (filters?: IncomeFilters) => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['incomes', filters],
    queryFn: async () => {
      let q = supabase
        .from('incomes')
        .select(`
          *,
          category:income_categories(id, name_en)
        `)
        .order('income_date', { ascending: false });

      if (filters?.startDate) {
        q = q.gte('income_date', filters.startDate);
      }
      if (filters?.endDate) {
        q = q.lte('income_date', filters.endDate);
      }
      if (filters?.categoryId) {
        q = q.eq('category_id', filters.categoryId);
      }

      const { data, error } = await q;
      if (error) throw error;
      return data as Income[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async (income: {
      category_id?: string;
      amount: number;
      description?: string;
      income_date: string;
      reference?: string;
    }) => {
      const { data, error } = await supabase
        .from('incomes')
        .insert(income)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incomes'] });
      queryClient.invalidateQueries({ queryKey: ['accounting-stats'] });
      toast({ title: 'Income added successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, category, ...income }: Partial<Income> & { id: string }) => {
      const { error } = await supabase
        .from('incomes')
        .update(income)
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incomes'] });
      queryClient.invalidateQueries({ queryKey: ['accounting-stats'] });
      toast({ title: 'Income updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('incomes')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incomes'] });
      queryClient.invalidateQueries({ queryKey: ['accounting-stats'] });
      toast({ title: 'Income deleted successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  return {
    incomes: query.data || [],
    isLoading: query.isLoading,
    error: query.error,
    createIncome: createMutation.mutateAsync,
    updateIncome: updateMutation.mutateAsync,
    deleteIncome: deleteMutation.mutateAsync,
    isCreating: createMutation.isPending,
    isUpdating: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
};
