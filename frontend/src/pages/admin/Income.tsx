import { useState } from 'react';
import { format } from '@/lib/bdDate';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useIncomes, Income } from '@/hooks/useIncomes';
import { useIncomeCategories } from '@/hooks/useIncomeCategories';
import { Plus, Pencil, Trash2, Loader2, Wallet } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const IncomeForm = ({ 
  income, 
  onSuccess, 
  onClose 
}: { 
  income?: Income; 
  onSuccess: () => void; 
  onClose: () => void;
}) => {
  const { categories, createCategory, isCreating: isCreatingCat } = useIncomeCategories();
  const { createIncome, updateIncome, isCreating, isUpdating } = useIncomes();
  const { toast } = useToast();
  const [newCatDialogOpen, setNewCatDialogOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const [formData, setFormData] = useState({
    category_id: income?.category_id || '',
    amount: income?.amount?.toString() || '',
    description: income?.description || '',
    income_date: income?.income_date || format(new Date(), 'yyyy-MM-dd'),
    reference: income?.reference || '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      toast({ title: 'Error', description: 'Please enter a valid amount', variant: 'destructive' });
      return;
    }

    try {
      if (income) {
        await updateIncome({
          id: income.id,
          category_id: formData.category_id || undefined,
          amount: parseFloat(formData.amount),
          description: formData.description || undefined,
          income_date: formData.income_date,
          reference: formData.reference || undefined,
        });
      } else {
        await createIncome({
          category_id: formData.category_id || undefined,
          amount: parseFloat(formData.amount),
          description: formData.description || undefined,
          income_date: formData.income_date,
          reference: formData.reference || undefined,
        });
      }
      onSuccess();
      onClose();
    } catch (error) {
      // Error handled by hook
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="income_date">Date *</Label>
          <Input
            id="income_date"
            type="date"
            value={formData.income_date}
            onChange={(e) => setFormData({ ...formData, income_date: e.target.value })}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="amount">Amount (৳) *</Label>
          <Input
            id="amount"
            type="number"
            min="0"
            step="0.01"
            placeholder="0.00"
            value={formData.amount}
            onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
            required
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="category">Category</Label>
        <div className="flex gap-2">
          <Select 
            value={formData.category_id} 
            onValueChange={(v) => setFormData({ ...formData, category_id: v })}
          >
            <SelectTrigger className="flex-1">
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent>
              {categories.map((cat) => (
                <SelectItem key={cat.id} value={cat.id}>
                  {cat.name_en}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Dialog open={newCatDialogOpen} onOpenChange={setNewCatDialogOpen}>
            <DialogTrigger asChild>
              <Button type="button" variant="outline" size="icon" className="shrink-0">
                <Plus className="h-4 w-4" />
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>New Income Category</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Category Name *</Label>
                  <Input
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="e.g., Consulting"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setNewCatDialogOpen(false)}>Cancel</Button>
                  <Button 
                    type="button" 
                    disabled={!newCatName.trim() || isCreatingCat}
                    onClick={async () => {
                      try {
                        await createCategory({ name_en: newCatName.trim(), description: null, is_active: true });
                        setNewCatName('');
                        setNewCatDialogOpen(false);
                      } catch {}
                    }}
                  >
                    {isCreatingCat && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Create
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="reference">Reference / Invoice #</Label>
        <Input
          id="reference"
          placeholder="e.g., INV-001"
          value={formData.reference}
          onChange={(e) => setFormData({ ...formData, reference: e.target.value })}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Textarea
          id="description"
          placeholder="Add notes about this income..."
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          rows={3}
        />
      </div>

      <div className="flex justify-end gap-2 pt-4">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isCreating || isUpdating}>
          {(isCreating || isUpdating) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {income ? 'Update Income' : 'Add Income'}
        </Button>
      </div>
    </form>
  );
};

const IncomePage = () => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingIncome, setEditingIncome] = useState<Income | undefined>();
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    categoryId: '',
  });

  const { incomes, isLoading, deleteIncome, isDeleting } = useIncomes(
    filters.startDate || filters.endDate || filters.categoryId
      ? {
          startDate: filters.startDate || undefined,
          endDate: filters.endDate || undefined,
          categoryId: filters.categoryId || undefined,
        }
      : undefined
  );
  const { categories } = useIncomeCategories();

  const handleEdit = (income: Income) => {
    setEditingIncome(income);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (window.confirm('Are you sure you want to delete this income?')) {
      await deleteIncome(id);
    }
  };

  const handleDialogClose = () => {
    setDialogOpen(false);
    setEditingIncome(undefined);
  };

  const totalIncome = incomes.reduce((sum, inc) => sum + inc.amount, 0);

  return (
    <AdminLayout>
      <AdminPageHeader
        title="Income Management"
        description="অতিরিক্ত আয় পরিচালনা"
      >
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => setEditingIncome(undefined)}>
              <Plus className="h-4 w-4 mr-2" />
              Add Income
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingIncome ? 'Edit Income' : 'Add New Income'}</DialogTitle>
            </DialogHeader>
            <IncomeForm 
              income={editingIncome} 
              onSuccess={() => {}} 
              onClose={handleDialogClose}
            />
          </DialogContent>
        </Dialog>
      </AdminPageHeader>

      {/* Summary Card */}
      <Card className="mb-6 bg-gradient-to-r from-blue-50 to-blue-100 dark:from-blue-950 dark:to-blue-900 border-blue-200">
        <CardContent className="pt-6">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-blue-200 dark:bg-blue-800 rounded-full">
              <Wallet className="h-6 w-6 text-blue-700 dark:text-blue-300" />
            </div>
            <div>
              <p className="text-sm text-blue-600 dark:text-blue-400">Total Income (Filtered)</p>
              <p className="text-3xl font-bold text-blue-700 dark:text-blue-300">
                ৳{totalIncome.toLocaleString()}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Filters */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-lg">Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-4">
            <div className="space-y-2">
              <Label>Start Date</Label>
              <Input
                type="date"
                value={filters.startDate}
                onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>End Date</Label>
              <Input
                type="date"
                value={filters.endDate}
                onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Category</Label>
              <Select 
                value={filters.categoryId} 
                onValueChange={(v) => setFilters({ ...filters, categoryId: v === 'all' ? '' : v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name_en}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end">
              <Button 
                variant="outline" 
                onClick={() => setFilters({ startDate: '', endDate: '', categoryId: '' })}
              >
                Clear Filters
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Income Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : incomes.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              <Wallet className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No income records found</p>
              <p className="text-sm">Click "Add Income" to record your first income</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="hidden md:table-cell">Description</TableHead>
                  <TableHead className="hidden sm:table-cell">Reference</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="w-24">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {incomes.map((income) => (
                  <TableRow key={income.id}>
                    <TableCell className="font-medium">
                      {format(new Date(income.income_date), 'dd MMM yyyy')}
                    </TableCell>
                    <TableCell>
                      {income.category ? (
                        <Badge variant="secondary">
                          {income.category.name_en}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell max-w-xs truncate">
                      {income.description || '-'}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {income.reference || '-'}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-green-600">
                      ৳{income.amount.toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleEdit(income)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(income.id)}
                          disabled={isDeleting}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </AdminLayout>
  );
};

export default IncomePage;
