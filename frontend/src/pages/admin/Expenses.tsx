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
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useExpenses, Expense } from '@/hooks/useExpenses';
import { useExpenseCategories } from '@/hooks/useExpenseCategories';
import { Plus, Pencil, Trash2, Loader2, Receipt, Check, Clock, RefreshCw } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank Transfer' },
  { value: 'bkash', label: 'bKash' },
  { value: 'nagad', label: 'Nagad' },
  { value: 'card', label: 'Card' },
  { value: 'other', label: 'Other' },
];

const ExpenseForm = ({ 
  expense, 
  onSuccess, 
  onClose 
}: { 
  expense?: Expense; 
  onSuccess: () => void; 
  onClose: () => void;
}) => {
  const { categories, createCategory, isCreating: isCreatingCat } = useExpenseCategories();
  const { createExpense, updateExpense, isCreating, isUpdating } = useExpenses();
  const { toast } = useToast();
  const [newCatDialogOpen, setNewCatDialogOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const [formData, setFormData] = useState({
    category_id: expense?.category_id || '',
    amount: expense?.amount?.toString() || '',
    description: expense?.description || '',
    expense_date: expense?.expense_date || format(new Date(), 'yyyy-MM-dd'),
    reference: expense?.reference || '',
    is_paid: expense?.is_paid ?? true,
    payment_method: expense?.payment_method || 'cash',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      toast({ title: 'Error', description: 'Please enter a valid amount', variant: 'destructive' });
      return;
    }

    try {
      if (expense) {
        await updateExpense({
          id: expense.id,
          category_id: formData.category_id || undefined,
          amount: parseFloat(formData.amount),
          description: formData.description || undefined,
          expense_date: formData.expense_date,
          reference: formData.reference || undefined,
          is_paid: formData.is_paid,
          payment_method: formData.payment_method,
        });
      } else {
        await createExpense({
          category_id: formData.category_id || undefined,
          amount: parseFloat(formData.amount),
          description: formData.description || undefined,
          expense_date: formData.expense_date,
          reference: formData.reference || undefined,
          is_paid: formData.is_paid,
          payment_method: formData.payment_method,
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
          <Label htmlFor="expense_date">Date *</Label>
          <Input
            id="expense_date"
            type="date"
            value={formData.expense_date}
            onChange={(e) => setFormData({ ...formData, expense_date: e.target.value })}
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
                  <div className="flex items-center gap-2">
                    {cat.name_en}
                    {cat.is_recurring && (
                      <RefreshCw className="h-3 w-3 text-muted-foreground" />
                    )}
                  </div>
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
                <DialogTitle>New Expense Category</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Category Name *</Label>
                  <Input
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="e.g., Transport"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setNewCatDialogOpen(false)}>Cancel</Button>
                  <Button 
                    type="button" 
                    disabled={!newCatName.trim() || isCreatingCat}
                    onClick={async () => {
                      try {
                        await createCategory({ name_en: newCatName.trim(), description: null, is_recurring: false, is_active: true });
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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="reference">Reference / Receipt #</Label>
          <Input
            id="reference"
            placeholder="e.g., REC-001"
            value={formData.reference}
            onChange={(e) => setFormData({ ...formData, reference: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="payment_method">Payment Method</Label>
          <Select 
            value={formData.payment_method} 
            onValueChange={(v) => setFormData({ ...formData, payment_method: v })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAYMENT_METHODS.map((method) => (
                <SelectItem key={method.value} value={method.value}>
                  {method.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Textarea
          id="description"
          placeholder="Add notes about this expense..."
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          rows={3}
        />
      </div>

      <div className="flex items-center gap-2">
        <Checkbox
          id="is_paid"
          checked={formData.is_paid}
          onCheckedChange={(checked) => setFormData({ ...formData, is_paid: checked as boolean })}
        />
        <Label htmlFor="is_paid" className="cursor-pointer">Paid</Label>
      </div>

      <div className="flex justify-end gap-2 pt-4">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isCreating || isUpdating}>
          {(isCreating || isUpdating) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {expense ? 'Update Expense' : 'Add Expense'}
        </Button>
      </div>
    </form>
  );
};

const ExpensesPage = () => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | undefined>();
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    categoryId: '',
    isPaid: undefined as boolean | undefined,
  });

  const { expenses, isLoading, deleteExpense, isDeleting } = useExpenses(
    filters.startDate || filters.endDate || filters.categoryId || filters.isPaid !== undefined
      ? {
          startDate: filters.startDate || undefined,
          endDate: filters.endDate || undefined,
          categoryId: filters.categoryId || undefined,
          isPaid: filters.isPaid,
        }
      : undefined
  );
  const { categories } = useExpenseCategories();

  const handleEdit = (expense: Expense) => {
    setEditingExpense(expense);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (window.confirm('Are you sure you want to delete this expense?')) {
      await deleteExpense(id);
    }
  };

  const handleDialogClose = () => {
    setDialogOpen(false);
    setEditingExpense(undefined);
  };

  const totalExpense = expenses.reduce((sum, exp) => sum + exp.amount, 0);
  const paidExpense = expenses.filter(e => e.is_paid).reduce((sum, exp) => sum + exp.amount, 0);
  const unpaidExpense = expenses.filter(e => !e.is_paid).reduce((sum, exp) => sum + exp.amount, 0);

  return (
    <AdminLayout>
      <AdminPageHeader
        title="Expense Management"
        description="ব্যয় পরিচালনা"
      >
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => setEditingExpense(undefined)}>
              <Plus className="h-4 w-4 mr-2" />
              Add Expense
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingExpense ? 'Edit Expense' : 'Add New Expense'}</DialogTitle>
            </DialogHeader>
            <ExpenseForm 
              expense={editingExpense} 
              onSuccess={() => {}} 
              onClose={handleDialogClose}
            />
          </DialogContent>
        </Dialog>
      </AdminPageHeader>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 mb-6">
        <Card className="bg-gradient-to-r from-orange-50 to-orange-100 dark:from-orange-950 dark:to-orange-900 border-orange-200">
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-orange-200 dark:bg-orange-800 rounded-full">
                <Receipt className="h-6 w-6 text-orange-700 dark:text-orange-300" />
              </div>
              <div>
                <p className="text-sm text-orange-600 dark:text-orange-400">Total Expenses</p>
                <p className="text-2xl font-bold text-orange-700 dark:text-orange-300">
                  ৳{totalExpense.toLocaleString()}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-green-100 dark:bg-green-900 rounded-full">
                <Check className="h-6 w-6 text-green-600 dark:text-green-400" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Paid</p>
                <p className="text-2xl font-bold text-green-600">
                  ৳{paidExpense.toLocaleString()}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-yellow-100 dark:bg-yellow-900 rounded-full">
                <Clock className="h-6 w-6 text-yellow-600 dark:text-yellow-400" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Pending</p>
                <p className="text-2xl font-bold text-yellow-600">
                  ৳{unpaidExpense.toLocaleString()}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-lg">Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-5">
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
            <div className="space-y-2">
              <Label>Status</Label>
              <Select 
                value={filters.isPaid === undefined ? 'all' : filters.isPaid ? 'paid' : 'unpaid'} 
                onValueChange={(v) => setFilters({ 
                  ...filters, 
                  isPaid: v === 'all' ? undefined : v === 'paid' 
                })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="unpaid">Unpaid</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end">
              <Button 
                variant="outline" 
                onClick={() => setFilters({ startDate: '', endDate: '', categoryId: '', isPaid: undefined })}
              >
                Clear
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Expense Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : expenses.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              <Receipt className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No expense records found</p>
              <p className="text-sm">Click "Add Expense" to record your first expense</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead className="hidden sm:table-cell">Category</TableHead>
                  <TableHead className="hidden md:table-cell">Description</TableHead>
                  <TableHead className="hidden sm:table-cell">Payment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="w-24">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {expenses.map((expense) => (
                  <TableRow key={expense.id}>
                    <TableCell className="font-medium">
                      {format(new Date(expense.expense_date), 'dd MMM yyyy')}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {expense.category ? (
                        <div className="flex items-center gap-1">
                          <Badge variant="secondary">
                            {expense.category.name_en}
                          </Badge>
                          {expense.category.is_recurring && (
                            <RefreshCw className="h-3 w-3 text-muted-foreground" />
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell max-w-xs truncate">
                      {expense.description || '-'}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell capitalize">
                      {expense.payment_method}
                    </TableCell>
                    <TableCell>
                      {expense.is_paid ? (
                        <Badge className="bg-green-100 text-green-700 hover:bg-green-100">
                          <Check className="h-3 w-3 mr-1" />
                          Paid
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-yellow-600 border-yellow-300">
                          <Clock className="h-3 w-3 mr-1" />
                          Pending
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-red-600">
                      ৳{expense.amount.toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleEdit(expense)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(expense.id)}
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

export default ExpensesPage;
