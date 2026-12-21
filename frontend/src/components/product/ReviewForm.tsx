import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useSubmitReview } from '@/hooks/useProductReviews';
import StarRating from './StarRating';
import { toast } from 'sonner';
import { Loader2, Send } from 'lucide-react';

interface ReviewFormProps {
  productId: string;
  onSuccess?: () => void;
}

const ReviewForm = ({ productId, onSuccess }: ReviewFormProps) => {
  const { mutate: submitReview, isPending } = useSubmitReview();
  
  const [rating, setRating] = useState(0);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [reviewText, setReviewText] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (rating === 0) {
      toast.error('রেটিং দিন (তারা চাপুন)');
      return;
    }

    if (!customerName.trim()) {
      toast.error('আপনার নাম লিখুন');
      return;
    }

    submitReview(
      {
        product_id: productId,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim() || undefined,
        rating,
        review_text: reviewText.trim() || undefined,
      },
      {
        onSuccess: () => {
          toast.success('ধন্যবাদ! যাচাইয়ের পর রিভিউটি দেখানো হবে।');
          setRating(0);
          setCustomerName('');
          setCustomerPhone('');
          setReviewText('');
          onSuccess?.();
        },
        onError: () => {
          toast.error('রিভিউ পাঠানো যায়নি, আবার চেষ্টা করুন');
        },
      }
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 font-bangla">
      {/* Rating */}
      <div className="space-y-2">
        <Label>রেটিং *</Label>
        <StarRating
          rating={rating}
          size="lg"
          interactive
          onRatingChange={setRating}
        />
      </div>

      {/* Name */}
      <div className="space-y-2">
        <Label htmlFor="customer-name">আপনার নাম *</Label>
        <Input
          id="customer-name"
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          placeholder="নাম"
          required
          maxLength={100}
        />
      </div>

      {/* Phone (Optional) */}
      <div className="space-y-2">
        <Label htmlFor="customer-phone">যে নম্বরে অর্ডার করেছিলেন (ঐচ্ছিক)</Label>
        <Input
          id="customer-phone"
          type="tel"
          value={customerPhone}
          onChange={(e) => setCustomerPhone(e.target.value)}
          placeholder="01XXXXXXXXX"
          maxLength={15}
        />
        <p className="text-xs text-muted-foreground">এই নম্বরে পণ্যটি ডেলিভারি হয়ে থাকলে রিভিউতে "যাচাইকৃত ক্রেতা" দেখাবে। নম্বর কাউকে দেখানো হয় না।</p>
      </div>

      {/* Review Text */}
      <div className="space-y-2">
        <Label htmlFor="review-text">আপনার অভিজ্ঞতা</Label>
        <Textarea
          id="review-text"
          value={reviewText}
          onChange={(e) => setReviewText(e.target.value)}
          placeholder="পণ্যটি কেমন লাগলো? মান, ডেলিভারি, ছবির সঙ্গে মিল…"
          rows={4}
          maxLength={1000}
        />
      </div>

      <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
        {isPending ? (
          <>
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            পাঠানো হচ্ছে…
          </>
        ) : (
          <>
            <Send className="h-4 w-4 mr-2" />
            রিভিউ পাঠান
          </>
        )}
      </Button>
    </form>
  );
};

export default ReviewForm;
