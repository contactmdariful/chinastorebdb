import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useProducts } from '@/hooks/useProducts';
import ProductGrid from '@/components/product/ProductGrid';

interface Props {
  title: string;
  subtitle?: string | null;
  /** "View all" opens this page (the category page, or the shop). */
  href: string;
  featured?: boolean;
  categorySlug?: string;
  /** 8 = two rows of four on a computer, four rows of two on a phone. */
  limit?: number;
}

/** One home-page product row: title (from Admin → Content → Homepage), up to 8 products, "View all". */
export default function ProductSection({ title, subtitle, href, featured, categorySlug, limit = 8 }: Props) {
  const { data: products, isLoading } = useProducts({ featured, categorySlug, limit });
  if (!isLoading && (!products || products.length === 0)) return null;
  return (
    <section className="section-container" data-home-section={categorySlug ? `category:${categorySlug}` : featured ? 'featured' : 'latest'}>
      <div className="mb-4 flex items-end justify-between gap-3 sm:mb-6">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-foreground sm:text-xl lg:text-2xl">{title}</h2>
          {subtitle && <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{subtitle}</p>}
          <div className="mt-2 h-1 w-10 rounded-full bg-primary" />
        </div>
        <Link to={href} className="flex shrink-0 items-center gap-1 text-sm font-semibold text-primary transition-colors hover:text-primary/80">
          View all <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <ProductGrid products={products} isLoading={isLoading} skeletonCount={limit} />
    </section>
  );
}
