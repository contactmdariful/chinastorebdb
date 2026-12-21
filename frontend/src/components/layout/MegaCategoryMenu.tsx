import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, ChevronRight } from 'lucide-react';
import { useCategoryTree, CategoryTreeNode } from '@/hooks/useCategoryTree';
import { cn } from '@/lib/utils';
import { getOptimizedImageUrl } from '@/lib/imageUtils';

const MegaCategoryMenu = () => {
  const { data: categories, isLoading } = useCategoryTree();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="bg-card rounded-lg border border-border shadow-lg overflow-hidden w-full">
        <div className="bg-primary text-primary-foreground px-4 py-3 flex items-center gap-2">
          <Menu className="h-5 w-5" />
          <span className="font-bold text-sm">Shop By Category</span>
        </div>
        <div className="p-2 space-y-1">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-10 bg-muted/50 rounded animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const displayCategories = categories || [];

  return (
    <div className="bg-card rounded-lg border border-border shadow-lg overflow-visible w-full">
      {/* Header */}
      <div className="bg-primary text-primary-foreground px-4 py-3 flex items-center gap-2 rounded-t-lg">
        <Menu className="h-5 w-5" />
        <span className="font-bold text-sm tracking-wide">Shop By Category</span>
      </div>

      {/* Category list */}
      <div className="relative">
        {displayCategories.map((cat) => (
          <CategoryItem
            key={cat.id}
            category={cat}
            isHovered={hoveredId === cat.id}
            onHover={() => setHoveredId(cat.id)}
            onLeave={() => setHoveredId(null)}
          />
        ))}

        {displayCategories.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            No categories yet
          </div>
        )}

        {/* View all */}
        <Link
          to="/shop"
          className="block px-4 py-3 text-sm font-semibold text-primary hover:bg-primary/5 border-t border-border/50 transition-colors text-center"
        >
          View All Products →
        </Link>
      </div>
    </div>
  );
};

const CategoryItem = ({
  category,
  isHovered,
  onHover,
  onLeave,
}: {
  category: CategoryTreeNode;
  isHovered: boolean;
  onHover: () => void;
  onLeave: () => void;
}) => {
  const hasChildren = category.children.length > 0;

  return (
    <div
      className="relative"
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
    >
      <Link
        to={`/category/${category.slug}`}
        className={cn(
          "flex items-center justify-between px-4 py-2.5 text-sm transition-colors",
          isHovered ? "bg-primary/5 text-primary" : "text-foreground hover:bg-muted/50"
        )}
      >
        <div className="flex items-center gap-3">
          {category.image_url && (
            <img
              src={getOptimizedImageUrl(category.image_url, 48)}
              alt={category.name_en}
              className="h-6 w-6 rounded object-cover"
              loading="lazy"
              decoding="async"
              width={24}
              height={24}
            />
          )}
          <span className="font-medium">{category.name_en}</span>
        </div>
        {hasChildren && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
      </Link>

      {/* Flyout sub-menu */}
      {hasChildren && isHovered && (
        <div className="absolute left-full top-0 z-50 ml-0 min-w-[220px] bg-card border border-border rounded-lg shadow-xl py-1 animate-in fade-in slide-in-from-left-2 duration-150">
          {category.children.map((child) => (
            <Link
              key={child.id}
              to={`/category/${child.slug}`}
              className="block px-4 py-2.5 text-sm text-foreground hover:bg-primary/5 hover:text-primary transition-colors"
            >
              {child.name_en}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export default MegaCategoryMenu;
