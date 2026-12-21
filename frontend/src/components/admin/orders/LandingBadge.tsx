import { Link } from 'react-router-dom';
import { ExternalLink, LayoutTemplate } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/**
 * A small icon on an order that was placed on a landing page. Hover shows which page; click opens a small card with
 * the page link and a link to the landing pages' performance.
 */
export default function LandingBadge({ slug, className = '' }: { slug?: string | null; className?: string }) {
  if (!slug) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" title={`Landing page: /lp/${slug}`} aria-label={`Placed on the landing page ${slug}`} data-testid="order-landing-badge"
          onClick={(e) => e.stopPropagation()}
          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-violet-100 text-violet-700 hover:bg-violet-200 dark:bg-violet-950/50 dark:text-violet-300 ${className}`}>
          <LayoutTemplate className="h-3 w-3" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3 text-sm" onClick={(e) => e.stopPropagation()}>
        <p className="text-xs text-muted-foreground">Placed on landing page</p>
        <a href={`/lp/${slug}`} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center gap-1 break-all font-semibold text-violet-700 hover:underline dark:text-violet-300">
          /lp/{slug}<ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
        </a>
        <Link to="/admin/landing-pages/performance" className="mt-2 block text-xs text-primary hover:underline">View landing page performance</Link>
      </PopoverContent>
    </Popover>
  );
}
