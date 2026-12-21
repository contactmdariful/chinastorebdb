import { Badge } from '@/components/ui/badge';
import { adminThumbUrl } from '@/lib/adminThumb';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Edit, Trash2, Star, StarOff } from 'lucide-react';
import { ProductWithDetails } from '@/types/database';

interface ProductCardViewProps {
  products: ProductWithDetails[];
  onEdit: (product: ProductWithDetails) => void;
  onDelete: (id: string) => void;
  onToggleFeatured: (id: string, is_featured: boolean) => void;
  onToggleActive: (id: string, is_active: boolean) => void;
  getTotalStock: (variants: { stock: number }[]) => number;
}

const ProductCardView = ({
  products,
  onEdit,
  onDelete,
  onToggleFeatured,
  onToggleActive,
  getTotalStock,
}: ProductCardViewProps) => {
  return (
    <div className="grid gap-3 grid-cols-1">
      {products.map((product) => {
        const stock = getTotalStock(product.variants || []);
        return (
          <Card key={product.id} className="overflow-hidden">
            <CardContent className="p-0">
              <div className="flex gap-3 p-3">
                {/* Image */}
                <div className="h-20 w-20 rounded-md bg-muted overflow-hidden shrink-0">
                  {product.images[0] ? (
                    <img
                      src={adminThumbUrl(product.images[0].image_url, 80)}
                      alt={product.name_en}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center text-muted-foreground text-xs">
                      No img
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-medium text-sm leading-tight line-clamp-2">{product.name_en}</h3>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      onClick={() => onToggleFeatured(product.id, !product.is_featured)}
                    >
                      {product.is_featured ? (
                        <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                      ) : (
                        <StarOff className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  </div>

                  <p className="text-xs text-muted-foreground">SKU: {product.sku || 'N/A'}</p>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-primary">৳{product.price}</span>
                    {product.compare_price && (
                      <span className="text-xs text-muted-foreground line-through">৳{product.compare_price}</span>
                    )}
                    <Badge variant="outline" className="text-[10px] px-1.5">
                      Stock: {stock}
                    </Badge>
                  </div>
                </div>
              </div>

              {/* Bottom actions */}
              <div className="flex items-center justify-between border-t px-3 py-2 bg-muted/30">
                <Badge
                  variant={product.is_active ? 'default' : 'secondary'}
                  className="cursor-pointer text-xs"
                  onClick={() => onToggleActive(product.id, !product.is_active)}
                >
                  {product.is_active ? 'Active' : 'Inactive'}
                </Badge>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onEdit(product)}>
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => onDelete(product.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
};

export default ProductCardView;
