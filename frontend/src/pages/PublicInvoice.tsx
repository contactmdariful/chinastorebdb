import { useEffect, useRef } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Download, Printer, ArrowLeft, Loader2 } from 'lucide-react';
import PrintableInvoice from '@/components/admin/PrintableInvoice';
import { useSiteInfo, useShippingRates } from '@/hooks/useSettings';
import { Order, OrderItem } from '@/types/database';
import SEOHead from '@/components/common/SEOHead';

interface OrderItemWithImage extends OrderItem {
  product_image?: string | null;
}

const PublicInvoice = () => {
  const { orderNumber } = useParams<{ orderNumber: string }>();
  const [searchParams] = useSearchParams();
  const accessKey = searchParams.get('k');
  const printRef = useRef<HTMLDivElement>(null);
  const { data: siteInfo } = useSiteInfo();
  const { data: rates } = useShippingRates();

  const { data, isLoading, error } = useQuery({
    queryKey: ['public-invoice', orderNumber, accessKey],
    queryFn: async () => {
      if (!orderNumber || !accessKey) throw new Error('This invoice link is incomplete. Please ask us for a new link.');

      const { data: lookup, error: lookupErr } = await (supabase as any).rpc('public_order_lookup_secure', {
        _order_number: orderNumber, _access_key: accessKey,
      });

      if (lookupErr) throw lookupErr;
      if (!lookup?.order) throw new Error('Order not found');

      const orderItems: OrderItemWithImage[] = (lookup.items || []) as OrderItemWithImage[];

      return {
        order: lookup.order as Order,
        orderItems,
        courierName: (lookup.courier_name as string | null) || undefined,
      };
    },
    enabled: !!orderNumber,
  });

  useEffect(() => {
    if (data?.order?.order_number) {
      document.title = `Invoice ${data.order.order_number}`;
    }
  }, [data]);

  const handlePrint = () => window.print();
  const handleDownload = () => window.print(); // Browser "Save as PDF" via print dialog

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30">
      <SEOHead title="Invoice - ChinaStoreBD" canonicalPath="/invoice" noindex />
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-muted/30 p-4 text-center">
        <h1 className="text-xl font-semibold">Invoice not found</h1>
        <p className="text-sm text-muted-foreground">
          {error instanceof Error ? error.message : 'The order you are looking for does not exist.'}
        </p>
        <Button asChild variant="outline">
          <Link to="/"><ArrowLeft className="h-4 w-4 mr-2" />Back to home</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/30">
      {/* Action bar — hidden when printing */}
      <div className="print:hidden sticky top-0 z-10 bg-background border-b shadow-sm">
        <div className="max-w-[820px] mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-semibold truncate">
              Invoice {data.order.order_number}
            </h1>
            <p className="text-xs text-muted-foreground truncate">
              {data.order.customer_name}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button onClick={handleDownload} size="sm" variant="outline" className="gap-1.5">
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Download PDF</span>
            </Button>
            <Button onClick={handlePrint} size="sm" className="gap-1.5">
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">Print</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Invoice content */}
      <div className="py-6 px-2 sm:px-4">
        <div className="bg-white rounded-lg shadow-sm overflow-x-auto print:shadow-none print:rounded-none">
          <PrintableInvoice
            ref={printRef}
            order={data.order}
            orderItems={data.orderItems}
            siteInfo={siteInfo}
            courierName={data.courierName}
            regularDelivery={data.order.shipping_zone === 'outside_dhaka' ? Number(rates?.outside_dhaka || 0) : Number(rates?.inside_dhaka || 0)}
          />
        </div>
      </div>

      {/* Print styles — hide everything except invoice */}
      <style>{`
        @media print {
          body { background: white !important; }
          .print\\:hidden { display: none !important; }
        }
      `}</style>
    </div>
  );
};

export default PublicInvoice;
