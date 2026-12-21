import { useState } from 'react';
import { BadgeCheck, MessageSquarePlus, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useProductReviews, useReviewStats } from '@/hooks/useProductReviews';
import { format } from '@/lib/bdDate';
import StarRating from './StarRating';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import ReviewForm from './ReviewForm';

interface ProductReviewsProps {
  productId: string;
  /** Inside the product page's "Customer Reviews" panel: no own heading. */
  embedded?: boolean;
}

/**
 * Customer reviews: always shown, so the first buyer can write one. Only approved reviews are listed;
 * "যাচাইকৃত ক্রেতা" when the reviewer's phone has a delivered order of this product (set by the server).
 */
const ProductReviews = ({ productId, embedded = false }: ProductReviewsProps) => {
  const { data: reviews, isLoading: reviewsLoading } = useProductReviews(productId);
  const { data: stats, isLoading: statsLoading } = useReviewStats(productId);
  const [open, setOpen] = useState(false);
  const total = stats?.totalReviews || 0;

  const writeButton = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="font-bangla">
          <MessageSquarePlus className="mr-2 h-4 w-4" />রিভিউ লিখুন
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle className="font-bangla">আপনার রিভিউ</DialogTitle></DialogHeader>
        <ReviewForm productId={productId} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );

  // No approved review yet: the section stays hidden (no empty box on the page).
  if (reviewsLoading || statsLoading || total === 0) return null;

  return (
    <section className="font-bangla" id="reviews" aria-labelledby="reviews-title">
      <div className={embedded ? 'mb-4 flex justify-end' : 'mb-4 flex items-center justify-between gap-3'}>
        <h2 id="reviews-title" className={embedded ? 'sr-only' : 'text-xl font-bold md:text-2xl'}>ক্রেতাদের রিভিউ</h2>
        {writeButton}
      </div>

      {total === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 p-6 text-center">
            <MessageSquarePlus className="h-10 w-10 text-muted-foreground/50" />
            <p className="font-medium">এখনো কোনো রিভিউ নেই</p>
            <p className="text-sm text-muted-foreground">পণ্যটি হাতে পেয়ে থাকলে আপনার অভিজ্ঞতা লিখে অন্য ক্রেতাদের সাহায্য করুন।</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardContent className="p-5">
              <div className="mb-4 text-center">
                <div className="text-4xl font-bold">{stats?.averageRating.toFixed(1)}</div>
                <StarRating rating={stats?.averageRating || 0} size="md" />
                <p className="mt-1 text-sm text-muted-foreground">{total.toLocaleString('bn-BD')}টি রিভিউ</p>
              </div>
              <div className="space-y-1.5">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = stats?.ratingDistribution[star] || 0;
                  return (
                    <div key={star} className="flex items-center gap-2 text-sm">
                      <span className="w-3">{star}</span>
                      <StarRating rating={1} maxRating={1} size="sm" />
                      <Progress value={total ? (count / total) * 100 : 0} aria-label={`${star}-star reviews`} className="h-2 flex-1" />
                      <span className="w-6 text-right text-muted-foreground">{count}</span>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
          <div className="space-y-3 md:col-span-2">
            {(reviews || []).map((review) => (
              <Card key={review.id}>
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted"><User className="h-5 w-5 text-muted-foreground" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-semibold">
                          {review.customer_name}
                          {review.is_verified && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                              <BadgeCheck className="h-3.5 w-3.5" />যাচাইকৃত ক্রেতা
                            </span>
                          )}
                        </span>
                        <span className="text-xs text-muted-foreground">{format(new Date(review.created_at), 'dd MMM yyyy')}</span>
                      </div>
                      <StarRating rating={review.rating} size="sm" />
                      {review.district && <p className="text-xs text-muted-foreground">{review.district}</p>}
                      {review.review_text && <p className="mt-2 text-sm leading-relaxed text-foreground/80">{review.review_text}</p>}
                      {review.image_url && (
                        <img src={getOptimizedImageUrl(review.image_url, 320)} alt={`${review.customer_name}-এর পাঠানো ছবি`} loading="lazy" decoding="async"
                          width={160} height={160} className="mt-2 h-32 w-32 rounded-lg border object-cover" />
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

export default ProductReviews;
