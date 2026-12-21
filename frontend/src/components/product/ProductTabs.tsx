import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLanguage } from '@/contexts/LanguageContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { productDescription } from '@/lib/richDescription';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

/** Shows about five lines; the rest opens with "আরও পড়ুন" (only when there is more). */
function ReadMore({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) setLong(el.scrollHeight > el.clientHeight + 8);
  }, [children]);
  return (
    <div>
      <div ref={ref} className={open ? 'text-muted-foreground' : 'relative max-h-[9.5rem] overflow-hidden text-muted-foreground'}>
        {children}
        {!open && long && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-background to-transparent" aria-hidden />}
      </div>
      {long && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="mt-2 min-h-11 rounded-lg border px-4 font-bangla text-sm font-semibold text-primary touch-manipulation">
          {open ? 'কম দেখুন' : 'আরও পড়ুন'}
        </button>
      )}
    </div>
  );
}

interface ProductTabsProps {
  description?: string | null;
  /** Rich editor HTML; wins over the legacy description when it has content. */
  descriptionHtml?: string | null;
  sku?: string | null;
  specifications?: Array<{ spec_key: string; spec_value: string }>;
}

const ProductTabs = ({ description, descriptionHtml, sku, specifications = [] }: ProductTabsProps) => {
  const { t } = useLanguage();
  const isMobile = useIsMobile();
  const descriptionView = useMemo(
    () => productDescription(descriptionHtml, description),
    [descriptionHtml, description],
  );

  const specificationsContent = specifications.length > 0 ? (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border border-border rounded-lg overflow-hidden">
        <thead>
          <tr className="bg-muted">
            <th className="px-4 py-2.5 text-left font-semibold text-foreground border-b border-border w-1/3">Feature</th>
            <th className="px-4 py-2.5 text-left font-semibold text-foreground border-b border-border">Specification</th>
          </tr>
        </thead>
        <tbody>
          {specifications.map((spec, idx) => (
            <tr key={idx} className={idx % 2 === 0 ? 'bg-muted/20' : 'bg-background'}>
              <td className="px-4 py-2.5 font-medium text-foreground whitespace-nowrap border-b border-border/50">
                {spec.spec_key}
              </td>
              <td className="px-4 py-2.5 text-muted-foreground border-b border-border/50">
                {spec.spec_value}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="text-sm text-muted-foreground">No specifications available</p>
  );
  
  const items = [
    {
      value: 'description',
      label: t('product.description'),
      content: descriptionView.kind === 'html' ? (
        <ReadMore><div
          className="rd-prose max-w-none rich-description"
          dangerouslySetInnerHTML={{ __html: descriptionView.html }}
        /></ReadMore>
      ) : descriptionView.kind === 'text' ? (
        <ReadMore><div className="rich-description whitespace-pre-line">{descriptionView.text}</div></ReadMore>
      ) : (
        <p className="text-sm text-muted-foreground">No description available</p>
      ),
      show: true,
    },
    {
      value: 'specifications',
      label: 'Specifications',
      content: specificationsContent,
      show: specifications.length > 0,
    },
  ].filter(item => item.show);

  // Only the description: the first few lines, then "আরও পড়ুন".
  if (items.length === 1) {
    return (
      <section aria-labelledby="product-description-title">
        <h2 id="product-description-title" className="mb-3 border-b pb-2 font-bangla text-xl font-bold text-foreground md:text-2xl">পণ্যের বিবরণ</h2>
        {items[0].content}
      </section>
    );
  }

  if (isMobile) {
    return (
      <Accordion type="single" collapsible defaultValue="description" className="w-full">
        {items.map((item) => (
          <AccordionItem key={item.value} value={item.value}>
            <AccordionTrigger className="text-sm font-medium">
              {item.label}
            </AccordionTrigger>
            <AccordionContent className="text-muted-foreground">
              {item.content}
              {item.value === 'description' && sku && (
                <p className="mt-3 text-xs text-muted-foreground">
                  {t('product.sku')}: {sku}
                </p>
              )}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    );
  }

  return (
    <Tabs defaultValue="description" className="w-full">
      <TabsList className="w-full justify-start border-b bg-transparent p-0 h-auto">
        {items.map((item) => (
          <TabsTrigger
            key={item.value}
            value={item.value}
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-2.5"
          >
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {items.map((item) => (
        <TabsContent key={item.value} value={item.value} className="pt-4 text-muted-foreground">
          {item.content}
          {item.value === 'description' && sku && (
            <p className="mt-4 text-xs text-muted-foreground">
              {t('product.sku')}: {sku}
            </p>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
};

export default ProductTabs;
