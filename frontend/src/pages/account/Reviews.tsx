import { useState } from 'react';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { Empty, Loading, PageTitle, Panel, Thumb, usePortal, useRefreshPortal, when } from '@/components/account/shared';
import { portal } from '@/lib/customerPortal';
import { cn } from '@/lib/utils';

interface Mine { id: string; product_name: string; rating: number; comment: string | null; is_approved: boolean; created_at: string | null; image_url: string | null }
interface Todo { product_id: string; product_name: string; order_number: string; image_url: string | null }

const Stars = ({ value, onChange }: { value: number; onChange?: (n: number) => void }) => (
  <div className="flex gap-0.5">{[1, 2, 3, 4, 5].map((n) => (
    <button key={n} type="button" disabled={!onChange} onClick={() => onChange?.(n)} aria-label={`${n} star`}>
      <Star className={cn('h-5 w-5', n <= value ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40')} />
    </button>))}</div>
);

function ReviewForm({ t }: { t: Todo }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshPortal();
  const send = async () => {
    if (!rating) return toast.error('Choose a star rating');
    setBusy(true);
    try { await portal('review-save', { product_id: t.product_id, rating, comment }); toast.success('Thanks! Your review will show after approval.'); refresh(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Panel>
      <div className="flex gap-3">
        <Thumb src={t.image_url} alt={t.product_name} className="h-16 w-16" />
        <div className="min-w-0 flex-1"><p className="line-clamp-1 font-semibold">{t.product_name}</p><p className="text-xs text-muted-foreground">Order #{t.order_number}</p><div className="mt-1"><Stars value={rating} onChange={setRating} /></div></div>
      </div>
      <Textarea className="mt-3" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Share your experience (optional)" maxLength={2000} />
      <Button className="mt-3 rounded-full" size="sm" disabled={busy} onClick={send}>Submit review</Button>
    </Panel>
  );
}

export default function Reviews() {
  const { data, isLoading } = usePortal<{ reviews: Mine[]; to_review: Todo[] }>('reviews');
  if (isLoading) return <Loading />;
  const mine = data?.reviews ?? [];
  const todo = data?.to_review ?? [];
  return (
    <div className="space-y-6">
      <PageTitle title="Reviews" hint="Rate the products you received" />
      {todo.length > 0 && <section><h2 className="mb-3 font-bold">Waiting for your review</h2><div className="grid gap-3 md:grid-cols-2">{todo.map((t) => <ReviewForm key={t.product_id} t={t} />)}</div></section>}
      <section>
        <h2 className="mb-3 font-bold">Your reviews</h2>
        {mine.length === 0 ? <Empty icon={<Star className="h-6 w-6" />} title="No reviews yet" text="After an order is delivered you can review it here." /> : (
          <div className="space-y-3">{mine.map((r) => (
            <Panel key={r.id}><div className="flex gap-3"><Thumb src={r.image_url} alt={r.product_name} className="h-14 w-14" />
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{r.product_name}</p>
                <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', r.is_approved ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-800')}>{r.is_approved ? 'Published' : 'Waiting for approval'}</span></div>
                <Stars value={r.rating} />{r.comment && <p className="mt-1.5 text-sm">{r.comment}</p>}{r.created_at && <p className="mt-1 text-xs text-muted-foreground">{when(r.created_at)}</p>}</div></div></Panel>
          ))}</div>)}
      </section>
    </div>
  );
}
