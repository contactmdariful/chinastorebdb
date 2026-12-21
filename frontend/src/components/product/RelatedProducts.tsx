import { useLanguage } from '@/contexts/LanguageContext';
import { useRelatedProducts } from '@/hooks/useRelatedProducts';
import ProductCard from './ProductCard';
import { Skeleton } from '@/components/ui/skeleton';
import { useProductRatings } from '@/hooks/useProductRatings';

interface RelatedProductsProps {
  productId: string;
  categoryIds: string[];
}

const RelatedProducts = ({ productId, categoryIds }: RelatedProductsProps) => {
  const { t } = useLanguage();
  const { data: products, isLoading } = useRelatedProducts(productId, categoryIds);
  const { getRating } = useProductRatings();
  
  if (isLoading) {
    return (
      <section className="py-8 border-t">
        <h2 className="text-xl font-semibold mb-4">{t('product.relatedProducts')}</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-3">
              <Skeleton className="aspect-square rounded-lg" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      </section>
    );
  }
  
  if (!products || products.length === 0) {
    return null;
  }

  // Two columns on phones, four on desktop; each card has its own "Add to Cart" (owner, Dec 2026).
  return (
    <section className="border-t pt-8">
      <h2 className="mb-4 text-lg font-semibold md:text-2xl">Related Products</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} ratingData={getRating(product.id)} cartOnly />
        ))}
      </div>
    </section>
  );
};

export default RelatedProducts;
