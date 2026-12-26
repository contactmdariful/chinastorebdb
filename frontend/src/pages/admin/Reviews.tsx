import { useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import AddReviewDialog from '@/components/admin/reviews/AddReviewDialog';
import { useAdminReviews, useApproveReview, useDeleteReview, useReviewsStats } from '@/hooks/useAdminReviews';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import StarRating from '@/components/product/StarRating';
import { format } from '@/lib/bdDate';
import { Check, X, Trash2, Search, Star, Clock, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Checkbox } from '@/components/ui/checkbox';
import { useListParams } from '@/hooks/useListParams';
import ViewTabs from '@/components/admin/list/ViewTabs';
import FilterChips, { type FilterChip } from '@/components/admin/list/FilterChips';
import BulkBar from '@/components/admin/list/BulkBar';
import Paginator, { pageRows } from '@/components/admin/list/Paginator';
import ConfirmDialog from '@/components/admin/list/ConfirmDialog';
import { EyeOff, ImageIcon } from 'lucide-react';



const Reviews = () => {
  // View, filters and page in the address; pending reviews first, as before.
  const [f, setF] = useListParams({ view: 'pending', q: '', rating: '', product: '', page: '1', size: '25' });
  const search = f.q;
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const queryClient = useQueryClient();
  const { data: reviews, isLoading } = useAdminReviews('all');
  const { data: stats } = useReviewsStats();
  const { mutate: approveReview, isPending: isApproving } = useApproveReview();
  const { mutate: deleteReview, isPending: isDeleting } = useDeleteReview();

  const handleApprove = (reviewId: string, approve: boolean) => {
    approveReview(
      { reviewId, approve },
      {
        onSuccess: () => {
          toast.success(approve ? 'Review approved' : 'Review rejected');
        },
        onError: () => {
          toast.error('Failed to update review');
        },
      }
    );
  };

  const handleDelete = () => {
    if (!deleteId) return;
    deleteReview(deleteId, {
      onSuccess: () => {
        toast.success('Review deleted');
        setDeleteId(null);
      },
      onError: () => {
        toast.error('Failed to delete review');
      },
    });
  };

  const inView = (r: { is_approved: boolean; image_url?: string | null }, view: string) =>
    view === 'pending' ? !r.is_approved : view === 'approved' ? r.is_approved : view === 'photos' ? !!r.image_url : true;
  const products = [...new Map((reviews || []).filter((r) => r.products).map((r) => [r.product_id, r.products!.name_en])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const bulk = useMutation({
    mutationFn: async ({ ids, action }: { ids: string[]; action: 'approve' | 'hide' | 'delete' }) => {
      const q = supabase.from('product_reviews');
      const { error } = action === 'delete' ? await q.delete().in('id', ids) : await q.update({ is_approved: action === 'approve' }).in('id', ids);
      if (error) throw error;
      return { n: ids.length, action };
    },
    onSuccess: ({ n, action }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['admin-reviews-stats'] });
      setSelected(new Set());
      toast.success(`${n} review${n === 1 ? '' : 's'} ${action === 'approve' ? 'approved' : action === 'hide' ? 'hidden' : 'deleted'}`);
    },
    onError: () => toast.error('Failed to update reviews'),
  });
  const filteredReviews = reviews?.filter((review) => {
    if (!inView(review, f.view)) return false;
    if (f.rating && review.rating !== Number(f.rating)) return false;
    if (f.product && review.product_id !== f.product) return false;
    if (!search) return true;
    const searchLower = search.toLowerCase();
    return (
      review.customer_name.toLowerCase().includes(searchLower) ||
      review.review_text?.toLowerCase().includes(searchLower) ||
      review.products?.name_en.toLowerCase().includes(searchLower)
    );
  });  const pageSize = Number(f.size) || 25;
  const { rows: shownReviews, page } = pageRows(filteredReviews || [], Number(f.page) || 1, pageSize);
  const selectedIds = [...selected].filter((id) => (reviews || []).some((r) => r.id === id));
  const pageAllSelected = shownReviews.length > 0 && shownReviews.every((r) => selected.has(r.id));
  const viewCount = (v: string) => (reviews || []).filter((r) => inView(r, v)).length;
  const chips: FilterChip[] = [
    ...(f.q ? [{ key: 'q', label: `Search: ${f.q}`, onRemove: () => setF({ q: '' }) }] : []),
    ...(f.rating ? [{ key: 'rating', label: `${f.rating} star${f.rating === '1' ? '' : 's'}`, onRemove: () => setF({ rating: '' }) }] : []),
    ...(f.product ? [{ key: 'product', label: `Product: ${products.find(([id]) => id === f.product)?.[1] ?? '…'}`, onRemove: () => setF({ product: '' }) }] : []),
  ];


  return (
    <AdminLayout>
      <div className="space-y-6 pb-24">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Reviews Management</h1>
            <p className="text-muted-foreground">
              Approve, reject, or delete customer reviews
            </p>
          </div>
          <AddReviewDialog />
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">Total Reviews</CardTitle>
              <Star className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats?.total || 0}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">Pending</CardTitle>
              <Clock className="h-4 w-4 text-amber-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-600">{stats?.pending || 0}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">Approved</CardTitle>
              <CheckCircle className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">{stats?.approved || 0}</div>
            </CardContent>
          </Card>
        </div>

        <ViewTabs label="Review views" value={f.view} onChange={(view) => setF({ view })} tabs={[
          { value: 'all', label: 'All', count: viewCount('all') }, { value: 'pending', label: 'Pending', count: viewCount('pending'), tone: 'warning' },
          { value: 'approved', label: 'Approved', count: viewCount('approved') }, { value: 'photos', label: 'With photo', count: viewCount('photos') },
        ]} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search by customer, product or review" value={f.q} onChange={(e) => setF({ q: e.target.value })} className="pl-9" aria-label="Search reviews" />
          </div>
          <Select value={f.rating || 'all'} onValueChange={(v) => setF({ rating: v === 'all' ? '' : v })}>
            <SelectTrigger className="w-full sm:w-[150px]" aria-label="Rating"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All ratings</SelectItem>{['5', '4', '3', '2', '1'].map((r) => <SelectItem key={r} value={r}>{r} star{r === '1' ? '' : 's'}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={f.product || 'all'} onValueChange={(v) => setF({ product: v === 'all' ? '' : v })}>
            <SelectTrigger className="w-full sm:w-[220px]" aria-label="Product"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All products</SelectItem>{products.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
          </Select>
        </div>

        {/* Reviews Table */}
        <Card>
          <CardContent className="p-0">
            <FilterChips chips={chips} onClear={() => setF({ q: '', rating: '', product: '' })} resultLabel={`${filteredReviews?.length ?? 0} review${filteredReviews?.length === 1 ? '' : 's'}`} />
            <BulkBar className="m-3" count={selectedIds.length} noun="review" busy={bulk.isPending} onClear={() => setSelected(new Set())} actions={[
          { key: 'approve', label: 'Approve', icon: <Check className="h-3.5 w-3.5" />, onClick: () => bulk.mutate({ ids: selectedIds, action: 'approve' }) },
          { key: 'hide', label: 'Hide', icon: <EyeOff className="h-3.5 w-3.5" />, onClick: () => bulk.mutate({ ids: selectedIds, action: 'hide' }) },
          { key: 'delete', label: 'Delete', icon: <Trash2 className="h-3.5 w-3.5" />, danger: true, onClick: () => setBulkDeleteOpen(true) },
        ]} />
            {isLoading ? (
              <div className="p-6 space-y-4">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : filteredReviews && filteredReviews.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10"><Checkbox checked={pageAllSelected} aria-label="Select all on this page"
                        onCheckedChange={(v) => setSelected((cur) => { const n = new Set(cur); shownReviews.forEach((r) => (v === true ? n.add(r.id) : n.delete(r.id))); return n; })} /></TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Rating</TableHead>
                      <TableHead className="hidden md:table-cell">Review</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="hidden sm:table-cell">Date</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shownReviews.map((review) => (
                      <TableRow key={review.id} data-state={selected.has(review.id) ? 'selected' : undefined}>
                        <TableCell><Checkbox checked={selected.has(review.id)} aria-label={`Select review by ${review.customer_name}`}
                          onCheckedChange={(v) => setSelected((cur) => { const n = new Set(cur); if (v === true) n.add(review.id); else n.delete(review.id); return n; })} /></TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">{review.customer_name}</div>
                            {review.customer_phone && (
                              <div className="text-xs text-muted-foreground">
                                {review.customer_phone}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="text-sm">{review.products?.name_en}</span>
                        </TableCell>
                        <TableCell>
                          <StarRating rating={review.rating} size="sm" />
                        </TableCell>
                        <TableCell className="hidden md:table-cell max-w-xs">
                          <p className="text-sm text-muted-foreground line-clamp-2">
                            {review.image_url && <ImageIcon className="mr-1 inline h-3.5 w-3.5" aria-label="Has a photo" />}{review.review_text || '-'}
                          </p>
                        </TableCell>
                        <TableCell>
                          {review.is_approved ? (
                            <Badge variant="default" className="bg-green-600">
                              Approved
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Pending</Badge>
                          )}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell text-sm text-muted-foreground">
                          {format(new Date(review.created_at), 'MMM d, yyyy')}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            {!review.is_approved && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-green-600 hover:text-green-700 hover:bg-green-100"
                                onClick={() => handleApprove(review.id, true)}
                                disabled={isApproving}
                                title="Approve"
                              >
                                <Check className="h-4 w-4" />
                              </Button>
                            )}
                            {review.is_approved && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-amber-600 hover:text-amber-700 hover:bg-amber-100"
                                onClick={() => handleApprove(review.id, false)}
                                disabled={isApproving}
                                title="Reject"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                              onClick={() => setDeleteId(review.id)}
                              title="Delete"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <Paginator page={page} pageSize={pageSize} total={filteredReviews.length} onPage={(p) => setF({ page: String(p) })} onPageSize={(sz) => setF({ size: sz })} />
              </div>
            ) : (
              <div className="p-8 text-center text-muted-foreground">
                <Star className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No reviews found</p>
              </div>
            )}
          </CardContent>
        </Card>

        <ConfirmDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen} danger confirmLabel="Delete"
          title={`Delete ${selectedIds.length} review${selectedIds.length === 1 ? '' : 's'}?`} description="Deleted reviews cannot be brought back. To keep one off the site, use Hide instead."
          onConfirm={() => { bulk.mutate({ ids: selectedIds, action: 'delete' }); setBulkDeleteOpen(false); }} />

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Review</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete this review? This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={isDeleting}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </AdminLayout>
  );
};

export default Reviews;
