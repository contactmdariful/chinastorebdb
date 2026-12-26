import { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useParams, useLocation } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import ProductGrid from '@/components/product/ProductGrid';
import { useLanguage } from '@/contexts/LanguageContext';
import { trackMetaEvent } from '@/lib/metaPixel';
import { trackAd } from '@/lib/trackingHub';
import { useProductPage, useProductPriceBounds } from '@/hooks/useProducts';
import { PRODUCT_PAGE_SIZE } from '@/lib/productListing';
import { useCategoriesByType } from '@/hooks/useCategories';
import { useActiveBrands } from '@/hooks/useBrands';
import SEOHead from '@/components/common/SEOHead';
import BreadcrumbSchema, { BreadcrumbItem } from '@/components/common/BreadcrumbSchema';
import { getPublicOrigin } from '@/lib/utils';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Slider } from '@/components/ui/slider';
import { X, Filter, SlidersHorizontal, Check, ArrowUpDown, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetFooter,
  SheetClose,
} from '@/components/ui/sheet';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';

type SortOption = 'newest' | 'price_low' | 'price_high' | 'name_asc';

const Shop = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const routeParams = useParams<{ slug?: string }>();
  const location = useLocation();
  const isBrandRoute = location.pathname.startsWith('/brand/');
  const isCategoryRoute = location.pathname.startsWith('/category/');
  const searchQuery = searchParams.get('search') || '';
  const brandSlug = isBrandRoute ? (routeParams.slug || '') : '';
  const categorySlug = isCategoryRoute ? (routeParams.slug || '') : (searchParams.get('category') || '');
  const [selectedFilters, setSelectedFilters] = useState<Record<string, string[]>>({
    product_type: categorySlug ? [categorySlug] : [],
  });
  const [selectedPriceRange, setPriceRange] = useState<[number, number] | null>(null);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const { t } = useLanguage();
  const { data: categoriesGrouped } = useCategoriesByType();
  const { data: activeBrands } = useActiveBrands();
  const { data: bounds } = useProductPriceBounds();
  const priceStats = bounds || { min: 0, max: 5000 };
  const priceRange: [number, number] = selectedPriceRange || [priceStats.min, priceStats.max];
  const [queryPriceRange, setQueryPriceRange] = useState<[number, number] | undefined>();
  // Dragging a price slider never issues a request for each pointer movement.
  useEffect(() => {
    const timer = setTimeout(() => setQueryPriceRange(selectedPriceRange || undefined), 250);
    return () => clearTimeout(timer);
  }, [selectedPriceRange]);
  const listingFilters = useMemo(() => ({
    search: searchQuery,
    categoryGroups: Object.values(selectedFilters).filter(slugs => slugs.length > 0),
    brandSlug,
    brandIds: selectedBrands,
    priceRange: queryPriceRange,
    sort: sortBy,
  }), [searchQuery, selectedFilters, brandSlug, selectedBrands, queryPriceRange, sortBy]);
  const filterKey = JSON.stringify(listingFilters);
  const [pageSelection, setPageSelection] = useState({ key: '', page: 0 });
  const currentPage = pageSelection.key === filterKey ? pageSelection.page : 0;
  const { data: pageData, isLoading, isError, isFetching, refetch } = useProductPage(listingFilters, currentPage);
  const filteredProducts = pageData?.products || [];
  const totalProducts = pageData?.total || 0;
  const totalPages = Math.ceil(totalProducts / PRODUCT_PAGE_SIZE);
  const resultsRef = useRef<HTMLDivElement>(null);
  const changePage = (page: number) => {
    setPageSelection({ key: filterKey, page });
    resultsRef.current?.scrollIntoView({ block: 'start' });
  };
  // A revision may remove the final page. Recover to the final valid page.
  useEffect(() => {
    if (pageData && currentPage > 0 && currentPage >= totalPages) {
      setPageSelection({ key: filterKey, page: Math.max(0, totalPages - 1) });
    }
  }, [pageData, currentPage, totalPages, filterKey]);

  // Resolve brand from slug and auto-select in filter state
  const activeBrand = useMemo(() => {
    if (!brandSlug || !activeBrands) return null;
    return activeBrands.find((b) => b.slug === brandSlug) || null;
  }, [brandSlug, activeBrands]);

  useEffect(() => {
    if (activeBrand && !selectedBrands.includes(activeBrand.id)) {
      setSelectedBrands([activeBrand.id]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBrand?.id]);

  useEffect(() => {
    if (searchQuery) {
      trackMetaEvent('Search', { search_string: searchQuery });
      trackAd('search', { search_string: searchQuery });
    }
  }, [searchQuery]);

  useEffect(() => {
    if (categorySlug) {
      if (categoriesGrouped) {
        for (const [type, categories] of Object.entries(categoriesGrouped)) {
          const found = categories.find(c => c.slug === categorySlug);
          if (found) {
            setSelectedFilters(prev => ({
              ...Object.fromEntries(Object.entries(prev).map(([key, slugs]) => [key, slugs.filter(slug => slug !== categorySlug)])),
              [type]: [categorySlug],
            }));
            break;
          }
        }
      }
    }
  }, [categorySlug, categoriesGrouped]);

  const toggleFilter = (type: string, slug: string) => {
    setSelectedFilters(prev => {
      const current = prev[type] || [];
      const updated = current.includes(slug)
        ? current.filter(s => s !== slug)
        : [...current, slug];
      return { ...prev, [type]: updated };
    });
  };

  const clearFilters = () => {
    setSelectedFilters({ product_type: [] });
    setSelectedBrands([]);
    setPriceRange(null);
    setQueryPriceRange(undefined);
    setSortBy('newest');
    setSearchParams({});
  };

  const isPriceFiltered = priceRange[0] > priceStats.min || priceRange[1] < priceStats.max;

  const activeFilterCount = Object.values(selectedFilters).reduce(
    (sum, arr) => sum + arr.length, 0
  ) + (isPriceFiltered ? 1 : 0) + selectedBrands.length;
  
  const hasActiveFilters = activeFilterCount > 0;

  const sortOptions: { value: SortOption; label: string }[] = [
    { value: 'newest', label: 'Newest First' },
    { value: 'price_low', label: 'Price: Low to High' },
    { value: 'price_high', label: 'Price: High to Low' },
    { value: 'name_asc', label: 'Name: A to Z' },
  ];

  const filterTypeLabels: Record<string, string> = {
    product_type: 'Category',
  };

  // All categories flat for quick chip display
  const allCategories = useMemo(() => {
    if (!categoriesGrouped) return [];
    return Object.entries(categoriesGrouped).flatMap(([type, cats]) =>
      cats.map(c => ({ ...c, filterType: type }))
    );
  }, [categoriesGrouped]);

  const PriceRangeFilter = ({ className = '' }: { className?: string }) => (
    <div className={`space-y-4 ${className}`}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-foreground">Price Range</span>
        {isPriceFiltered && (
          <Button variant="ghost" size="sm" onClick={() => setPriceRange([priceStats.min, priceStats.max])} className="h-6 text-xs text-muted-foreground">
            Reset
          </Button>
        )}
      </div>
      <Slider value={priceRange} onValueChange={(value) => setPriceRange(value as [number, number])} min={priceStats.min} max={priceStats.max} step={50} className="w-full" />
      <div className="flex items-center justify-between text-sm">
        <span className="px-2.5 py-1 bg-muted rounded-lg font-semibold text-foreground">৳{priceRange[0]}</span>
        <span className="text-muted-foreground">—</span>
        <span className="px-2.5 py-1 bg-muted rounded-lg font-semibold text-foreground">৳{priceRange[1]}</span>
      </div>
    </div>
  );

  const FilterSectionDesktop = ({ type }: { type: string }) => {
    const categories = categoriesGrouped?.[type as keyof typeof categoriesGrouped] || [];
    const label = filterTypeLabels[type];
    const selectedCount = selectedFilters[type]?.length || 0;
    
    return (
      <AccordionItem value={type} className="border-b-0">
        <AccordionTrigger className="py-3 text-sm font-semibold hover:no-underline">
          <span className="flex items-center gap-2">
            {label}
            {selectedCount > 0 && (
              <Badge className="h-5 min-w-5 text-[10px] px-1.5 bg-primary text-primary-foreground">
                {selectedCount}
              </Badge>
            )}
          </span>
        </AccordionTrigger>
        <AccordionContent className="pb-3">
          <div className="space-y-1">
            {categories.map(category => {
              const isSelected = selectedFilters[type]?.includes(category.slug);
              return (
                <label key={category.id} className="flex items-center gap-2.5 cursor-pointer py-1.5 px-2 rounded-lg hover:bg-muted/50 transition-colors">
                  <Checkbox checked={isSelected} onCheckedChange={() => toggleFilter(type, category.slug)} />
                  <span className="text-sm text-foreground">{category.name_en}</span>
                </label>
              );
            })}
          </div>
        </AccordionContent>
      </AccordionItem>
    );
  };

  const FilterSectionMobile = ({ type }: { type: string }) => {
    const categories = categoriesGrouped?.[type as keyof typeof categoriesGrouped] || [];
    const label = filterTypeLabels[type];
    const selectedCount = selectedFilters[type]?.length || 0;
    
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold text-sm text-foreground flex items-center gap-2">
            {label}
            {selectedCount > 0 && (
              <Badge className="h-5 min-w-5 text-[10px] px-1.5 bg-primary text-primary-foreground">
                {selectedCount}
              </Badge>
            )}
          </h4>
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map(category => {
            const isSelected = selectedFilters[type]?.includes(category.slug);
            return (
              <button
                key={category.id}
                onClick={() => toggleFilter(type, category.slug)}
                className={`px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                  isSelected 
                    ? 'bg-primary text-primary-foreground shadow-sm' 
                    : 'bg-muted hover:bg-muted/80 text-foreground'
                }`}
              >
                {isSelected && <Check className="inline h-3 w-3 mr-1" />}
                {category.name_en}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const ActiveFilterTags = () => {
    if (!hasActiveFilters) return null;
    const allActiveFilters: { type: string; slug: string; name: string }[] = [];
    for (const [type, slugs] of Object.entries(selectedFilters)) {
      const categories = categoriesGrouped?.[type as keyof typeof categoriesGrouped] || [];
      for (const slug of slugs) {
        const category = categories.find(c => c.slug === slug);
        if (category) allActiveFilters.push({ type, slug, name: category.name_en });
      }
    }

    return (
      <div className="flex flex-wrap gap-2 mb-4">
        {allActiveFilters.map(({ type, slug, name }) => (
          <Badge key={`${type}-${slug}`} variant="secondary" className="pl-2.5 pr-1.5 py-1.5 gap-1 rounded-lg">
            <span className="text-xs font-medium">{name}</span>
            <button onClick={() => toggleFilter(type, slug)} className="ml-1 rounded-full hover:bg-foreground/10 p-0.5">
              <X className="h-3 w-3" />
            </button>
          </Badge>
        ))}
        {isPriceFiltered && (
          <Badge variant="secondary" className="pl-2.5 pr-1.5 py-1.5 gap-1 rounded-lg">
            <span className="text-xs font-medium">৳{priceRange[0]} - ৳{priceRange[1]}</span>
            <button onClick={() => setPriceRange([priceStats.min, priceStats.max])} className="ml-1 rounded-full hover:bg-foreground/10 p-0.5">
              <X className="h-3 w-3" />
            </button>
          </Badge>
        )}
        {selectedBrands.map((brandId) => {
          const brand = activeBrands?.find(b => b.id === brandId);
          return brand ? (
            <Badge key={brandId} variant="secondary" className="pl-2.5 pr-1.5 py-1.5 gap-1 rounded-lg">
              <span className="text-xs font-medium">{brand.name}</span>
              <button onClick={() => setSelectedBrands(prev => prev.filter(id => id !== brandId))} className="ml-1 rounded-full hover:bg-foreground/10 p-0.5">
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ) : null;
        })}
        <button onClick={clearFilters} className="text-xs text-destructive hover:text-destructive/80 font-medium px-2 py-1 transition-colors">
          Clear all
        </button>
      </div>
    );
  };

  // Look up the resolved category for accurate name & description
  const activeCategory = useMemo(() => {
    if (!categorySlug || !categoriesGrouped) return null;
    for (const cats of Object.values(categoriesGrouped)) {
      const found = cats.find((c) => c.slug === categorySlug);
      if (found) return found;
    }
    return null;
  }, [categorySlug, categoriesGrouped]);

  const canonicalPath = brandSlug
    ? `/brand/${brandSlug}`
    : categorySlug
      ? `/category/${categorySlug}`
      : '/shop';
  const categoryName = activeCategory?.name_en
    || (categorySlug ? categorySlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '');
  const brandName = activeBrand?.name
    || (brandSlug ? brandSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '');
  const pageTitle = brandSlug
    ? `${brandName} — Shop Genuine ${brandName} Products in Bangladesh`
    : categorySlug
      ? (activeCategory?.seo_title || `${categoryName} — Buy Online in Bangladesh`)
      : 'Shop All Products — Online Shopping';
  const pageDescription = brandSlug
    ? `Shop authentic ${brandName} products at ChinaStoreBD. Browse the full ${brandName} collection with quality guarantee and fast delivery across Bangladesh.`
    : categorySlug
      ? (activeCategory?.seo_description
        || activeCategory?.short_description
        || `Shop ${categoryName} at ChinaStoreBD. Discover the latest ${categoryName.toLowerCase()} products with quality guarantee and fast delivery across Bangladesh.`)
      : 'Browse the full ChinaStoreBD catalog. Quality products across electronics, fashion, home & lifestyle with best-in-market prices and fast delivery.';

  // Noindex internal search results and non-canonical filtered variants.
  // Brand pages are canonical, so a preselected brand on /brand/:slug should stay indexable.
  const nonCanonicalBrandFilter =
    !brandSlug && selectedBrands.length > 0;
  const hasSearchOrFilter =
    !!searchQuery ||
    nonCanonicalBrandFilter ||
    (!isCategoryRoute && Object.values(selectedFilters).some((v) => v.length > 0)) ||
    !!searchParams.get('sort');

  const shopJsonLd = brandSlug
    ? {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: pageTitle,
        url: `${getPublicOrigin()}${canonicalPath}`,
        description: pageDescription,
        about: {
          '@type': 'Brand',
          '@id': `${getPublicOrigin()}/brand/${brandSlug}#brand`,
          name: brandName,
          ...(activeBrand?.logo_url ? { logo: activeBrand.logo_url } : {}),
        },
      }
    : {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: pageTitle,
        url: `${getPublicOrigin()}${canonicalPath}`,
        description: pageDescription,
      };

  const breadcrumbItems: BreadcrumbItem[] = [
    { name: 'Home', path: '/' },
    { name: 'Shop', path: '/shop' },
    ...(brandSlug ? [{ name: brandName, path: `/brand/${brandSlug}` }] : []),
    ...(categorySlug ? [{ name: categoryName, path: `/category/${categorySlug}` }] : []),
  ];

  return (
    <Layout>
      <SEOHead
        title={pageTitle}
        description={pageDescription}
        canonicalPath={canonicalPath}
        jsonLd={shopJsonLd}
        noindex={hasSearchOrFilter}
      />
      <BreadcrumbSchema items={breadcrumbItems} />


      
      
      {/* Shop Header */}
      <div className="border-b border-border bg-card">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">{brandSlug ? brandName : categorySlug ? categoryName : t('nav.shop')}</h1>
              {filteredProducts && (
                <p className="text-sm text-muted-foreground mt-0.5">
                  {pageData ? `Showing ${filteredProducts.length ? currentPage * PRODUCT_PAGE_SIZE + 1 : 0}–${currentPage * PRODUCT_PAGE_SIZE + filteredProducts.length} of ${totalProducts} products` : 'Loading products…'}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
        {/* Toolbar: Sort + Filter */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            {/* Mobile Filter Button */}
            <Sheet open={isFilterOpen} onOpenChange={setIsFilterOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="sm" className="md:hidden h-9 gap-2 rounded-lg">
                  <SlidersHorizontal className="h-4 w-4" />
                  Filter
                  {activeFilterCount > 0 && (
                    <Badge className="h-5 min-w-5 text-[10px] px-1.5 bg-primary text-primary-foreground ml-1">
                      {activeFilterCount}
                    </Badge>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent side="bottom" className="h-[85vh] rounded-t-2xl p-0 flex flex-col bg-background">
                <SheetHeader className="px-4 py-4 border-b bg-background sticky top-0 z-10">
                  <div className="flex items-center justify-between">
                    <SheetTitle className="text-lg font-bold flex items-center gap-2">
                      <SlidersHorizontal className="h-5 w-5" />
                      Filters
                    </SheetTitle>
                    {hasActiveFilters && (
                      <Button variant="ghost" size="sm" onClick={clearFilters} className="text-destructive h-8">
                        Reset all
                      </Button>
                    )}
                  </div>
                </SheetHeader>
                <ScrollArea className="flex-1">
                  <div className="p-4 space-y-6">
                    <div className="p-4 bg-muted/30 rounded-xl">
                      <PriceRangeFilter />
                    </div>
                    <Separator />
                    <FilterSectionMobile type="product_type" />
                    {activeBrands && activeBrands.length > 0 && (
                      <>
                        <Separator />
                        <div className="space-y-3">
                          <h4 className="font-semibold text-sm text-foreground flex items-center gap-2">
                            Brand
                            {selectedBrands.length > 0 && (
                              <Badge className="h-5 min-w-5 text-[10px] px-1.5 bg-primary text-primary-foreground">
                                {selectedBrands.length}
                              </Badge>
                            )}
                          </h4>
                          <div className="flex flex-wrap gap-2">
                            {activeBrands.map(brand => {
                              const isSelected = selectedBrands.includes(brand.id);
                              return (
                                <button
                                  key={brand.id}
                                  onClick={() => setSelectedBrands(prev => isSelected ? prev.filter(id => id !== brand.id) : [...prev, brand.id])}
                                  className={`px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                                    isSelected ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted hover:bg-muted/80 text-foreground'
                                  }`}
                                >
                                  {isSelected && <Check className="inline h-3 w-3 mr-1" />}
                                  {brand.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </ScrollArea>
                <SheetFooter className="px-4 py-4 border-t bg-background sticky bottom-0">
                  <SheetClose asChild>
                    <Button className="w-full rounded-xl" size="lg">
                      <Filter className="h-4 w-4 mr-2" />
                      Show {totalProducts} Products
                    </Button>
                  </SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </div>

          {/* Sort */}
          <Select value={sortBy} onValueChange={(value: SortOption) => setSortBy(value)}>
            <SelectTrigger className="w-[160px] sm:w-[180px] h-9 bg-background rounded-lg">
              <ArrowUpDown className="h-3.5 w-3.5 mr-2 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-popover border shadow-lg z-50">
              {sortOptions.map(option => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {searchQuery && (
          <p className="text-muted-foreground mb-4">
            Results for "<span className="font-semibold text-foreground">{searchQuery}</span>"
          </p>
        )}

        <ActiveFilterTags />

        <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-6 lg:gap-8">
          {/* Desktop Sidebar */}
          <aside className="hidden md:block">
            <div className="sticky top-20 space-y-1 p-4 bg-card rounded-2xl border border-border/60 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-sm flex items-center gap-2 text-foreground">
                  <SlidersHorizontal className="h-4 w-4 text-primary" />
                  Filters
                </h3>
                {hasActiveFilters && (
                  <Button variant="ghost" size="sm" onClick={clearFilters} className="text-xs text-destructive h-7">
                    Clear
                  </Button>
                )}
              </div>
              <Separator className="mb-3" />
              <div className="pb-3">
                <PriceRangeFilter />
              </div>
              <Separator />
              <Accordion type="multiple" defaultValue={['product_type']} className="w-full">
                <FilterSectionDesktop type="product_type" />
              </Accordion>
              {activeBrands && activeBrands.length > 0 && (
                <>
                  <Separator className="my-2" />
                  <div className="space-y-2">
                    <span className="text-sm font-semibold text-foreground">Brand</span>
                    <div className="space-y-1">
                      {activeBrands.map(brand => {
                        const isSelected = selectedBrands.includes(brand.id);
                        return (
                          <label key={brand.id} className="flex items-center gap-2.5 cursor-pointer py-1.5 px-2 rounded-lg hover:bg-muted/50 transition-colors">
                            <Checkbox checked={isSelected} onCheckedChange={() => setSelectedBrands(prev => isSelected ? prev.filter(id => id !== brand.id) : [...prev, brand.id])} />
                            <span className="text-sm">{brand.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </aside>

          {/* Products Grid */}
          <div ref={resultsRef} className="scroll-mt-24" aria-busy={isFetching}>
            {isError ? (
              <div role="alert" className="text-center py-12 space-y-4">
                <p className="text-muted-foreground">Products could not be loaded.</p>
                <Button variant="outline" onClick={() => refetch()}><RefreshCw className="mr-2 h-4 w-4" />Retry</Button>
              </div>
            ) : <ProductGrid products={filteredProducts} isLoading={isLoading} skeletonCount={PRODUCT_PAGE_SIZE} withSidebar />}
            {totalPages > 1 && !isError && (
              <nav aria-label="Product pages" className="flex items-center justify-center gap-4 mt-6">
                <Button variant="outline" size="icon" aria-label="Previous product page" disabled={currentPage === 0 || isFetching} onClick={() => changePage(currentPage - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                <span aria-live="polite" className="text-sm text-muted-foreground">Page {currentPage + 1} of {totalPages}</span>
                <Button variant="outline" size="icon" aria-label="Next product page" disabled={currentPage + 1 >= totalPages || isFetching} onClick={() => changePage(currentPage + 1)}><ChevronRight className="h-4 w-4" /></Button>
              </nav>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default function ShopRoute() {
  const location = useLocation();
  // Changing collection/search resets its controls and page atomically.
  return <Shop key={`${location.pathname}${location.search}`} />;
}
