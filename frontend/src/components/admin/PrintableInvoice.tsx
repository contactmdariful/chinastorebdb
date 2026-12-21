import { customerNote } from "@/lib/orderNotes";
import { forwardRef } from 'react';
import { format } from '@/lib/bdDate';
import { Order } from '@/types/database';
import { QRCodeSVG } from 'qrcode.react';

interface OrderItemWithImage {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  product_price: number;
  /** Regular (compare) price at order time when the item was on offer. */
  regular_price?: number | null;
  size: string;
  color: string | null;
  quantity: number;
  total: number;
  created_at: string;
  product_image?: string | null;
}

interface PrintableInvoiceProps {
  order: Order;
  orderItems: OrderItemWithImage[];
  siteInfo?: {
    name_en: string;
    phone: string;
    email: string;
    address: string;
    logo_url?: string;
    header_logo_url?: string;
    square_logo_url?: string;
  };
  courierName?: string;
  /** Normal delivery charge for the order's zone — shown struck through when delivery was free. */
  regularDelivery?: number;
}

const PrintableInvoice = forwardRef<HTMLDivElement, PrintableInvoiceProps>(
  ({ order, orderItems, siteInfo, courierName, regularDelivery }, ref) => {

    const storeName = siteInfo?.name_en || 'ChinaStoreBD';
    const logoUrl = siteInfo?.header_logo_url || siteInfo?.logo_url || siteInfo?.square_logo_url;
    const n = (v: unknown) => Number(v || 0);
    const tk = (v: number) => `৳${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    const advancePaid = order.advance_payment_status === 'paid' ? n(order.advance_payment_amount) : 0;
    const discountAmount = n(order.discount_amount);
    const shipping = n(order.shipping_cost);
    const regularOf = (i: OrderItemWithImage) => (n(i.regular_price) > n(i.product_price) ? n(i.regular_price) : null);
    const regularTotal = orderItems.reduce((t, i) => t + (regularOf(i) ?? n(i.product_price)) * n(i.quantity), 0);
    const offerSaving = Math.max(0, regularTotal - n(order.subtotal));
    const freeDeliverySaving = shipping === 0 && n(regularDelivery) > 0 ? n(regularDelivery) : 0;
    const totalSaving = offerSaving + freeDeliverySaving + discountAmount;
    const due = Math.max(0, n(order.total) - advancePaid);
    const hasOffer = orderItems.some((i) => regularOf(i) !== null);

    return (
      <div ref={ref} className="print-invoice bg-white text-gray-900 p-8 max-w-[800px] mx-auto font-[system-ui]">
        {/* Header */}
        <div className="flex justify-between items-start mb-6">
          <div className="flex items-center gap-3">
            <div>
              {logoUrl ? (
                <img src={logoUrl} alt={storeName} className="invoice-logo h-14 max-w-[180px] w-auto object-contain" />
              ) : (
                <h1 className="text-xl font-bold text-gray-900">{storeName}</h1>
              )}
              {siteInfo?.address && <p className="text-xs text-gray-500 mt-1">{siteInfo.address}</p>}
              {siteInfo?.phone && <p className="text-xs text-gray-500">{siteInfo.phone}</p>}
            </div>
          </div>

          <div className="text-center">
            <h2 className="text-lg font-bold text-gray-900">Invoice {order.order_number}</h2>
            <p className="text-xs text-gray-500 mt-1">Ordered At: {format(new Date(order.created_at), 'MMM dd, yyyy')}</p>
            <span className={`payment-badge ${order.payment_status === 'paid' ? 'payment-badge-paid' : 'payment-badge-cod'}`}>
              {order.payment_status === 'paid' ? '✅ PAID' : '📦 COD'}
            </span>
          </div>

          <div className="flex-shrink-0">
            <QRCodeSVG value={order.order_number || ''} size={64} level="M" />
          </div>
        </div>

        <hr className="border-gray-300 mb-5" />

        {/* Customer Information */}
        <div className="mb-5">
          <h3 className="text-sm font-bold text-gray-900 mb-2">Customer Information:</h3>
          <div className="text-sm text-gray-700 space-y-1">
            <p><span className="font-semibold">Name:</span> {order.customer_name}</p>
            <p><span className="font-semibold">Phone:</span> {order.customer_phone}</p>
            <p><span className="font-semibold">Address:</span> {order.customer_address}</p>
          </div>
        </div>

        {/* Items Table */}
        <table className="w-full mb-5 text-sm border-collapse">
          <thead>
            <tr className="bg-gray-100">
              <th className="text-left py-2 px-2 font-semibold text-xs border border-gray-300">Image</th>
              <th className="text-left py-2 px-2 font-semibold text-xs border border-gray-300">Product</th>
              {hasOffer && <th className="text-right py-2 px-2 font-semibold text-xs border border-gray-300">Regular price</th>}
              <th className="text-right py-2 px-2 font-semibold text-xs border border-gray-300">{hasOffer ? 'Offer price' : 'Price'}</th>
              <th className="text-center py-2 px-2 font-semibold text-xs border border-gray-300">Qty</th>
              <th className="text-right py-2 px-2 font-semibold text-xs border border-gray-300">Total</th>
            </tr>
          </thead>
          <tbody>
            {orderItems.map((item) => {
              const regular = regularOf(item);
              return (
                <tr key={item.id}>
                  <td className="py-2 px-2 border border-gray-300 w-16">
                    {item.product_image ? (
                      <img src={item.product_image} alt={item.product_name} className="w-12 h-12 object-cover rounded" />
                    ) : (
                      <div className="w-12 h-12 bg-gray-100 rounded flex items-center justify-center text-[8px] text-gray-400">No img</div>
                    )}
                  </td>
                  <td className="py-2 px-2 border border-gray-300 font-medium text-gray-900">
                    {item.product_name}
                    {item.size && <span className="text-xs text-gray-500 ml-1">({item.size})</span>}
                    {item.color && <span className="text-xs text-gray-500 ml-1">- {item.color}</span>}
                    {regular !== null && <div className="text-xs text-green-700 font-semibold">You save {tk((regular - n(item.product_price)) * n(item.quantity))}</div>}
                  </td>
                  {hasOffer && (
                    <td className="py-2 px-2 border border-gray-300 text-right text-gray-500">{regular !== null ? <s>{tk(regular)}</s> : tk(n(item.product_price))}</td>
                  )}
                  <td className="py-2 px-2 border border-gray-300 text-right text-gray-900 font-medium">{tk(n(item.product_price))}</td>
                  <td className="py-2 px-2 border border-gray-300 text-center text-gray-600">{item.quantity}</td>
                  <td className="py-2 px-2 border border-gray-300 text-right font-semibold text-gray-900">{tk(n(item.total))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Summary */}
        <div className="flex justify-end mb-4">
          <div className="w-72">
            <table className="w-full text-sm">
              <tbody>
                {offerSaving > 0 && (
                  <>
                    <tr><td className="py-1 text-gray-600 border border-gray-300 px-2">Regular price</td><td className="py-1 text-right border border-gray-300 px-2 text-gray-500"><s>{tk(regularTotal)}</s></td></tr>
                    <tr><td className="py-1 text-green-700 border border-gray-300 px-2">Offer discount</td><td className="py-1 text-right font-semibold text-green-700 border border-gray-300 px-2">−{tk(offerSaving)}</td></tr>
                  </>
                )}
                <tr><td className="py-1 text-gray-600 border border-gray-300 px-2">Subtotal</td><td className="py-1 text-right font-semibold border border-gray-300 px-2">{tk(n(order.subtotal))}</td></tr>
                <tr>
                  <td className="py-1 text-gray-600 border border-gray-300 px-2">Delivery charge</td>
                  <td className="py-1 text-right font-semibold border border-gray-300 px-2">
                    {shipping > 0 ? tk(shipping) : <>{freeDeliverySaving > 0 && <s className="text-gray-400 font-normal mr-1">{tk(freeDeliverySaving)}</s>}<span className="text-green-700">FREE</span></>}
                  </td>
                </tr>
                {discountAmount > 0 && (
                  <tr><td className="py-1 text-green-700 border border-gray-300 px-2">Discount{order.discount_note ? ` (${order.discount_note})` : ''}</td><td className="py-1 text-right font-semibold text-green-700 border border-gray-300 px-2">−{tk(discountAmount)}</td></tr>
                )}
                <tr className="bg-gray-900 text-white">
                  <td className="py-1.5 px-2 font-bold border border-gray-900">Total</td>
                  <td className="py-1.5 px-2 text-right font-bold border border-gray-900">{tk(n(order.total))}</td>
                </tr>
                {advancePaid > 0 && (
                  <tr><td className="py-1 text-gray-600 border border-gray-300 px-2">Advance paid</td><td className="py-1 text-right font-semibold border border-gray-300 px-2">−{tk(advancePaid)}</td></tr>
                )}
                <tr>
                  <td className="py-1 font-bold border border-gray-300 px-2">{order.payment_status === 'paid' ? 'Paid' : 'Pay on delivery'}</td>
                  <td className="py-1 text-right font-bold border border-gray-300 px-2">{order.payment_status === 'paid' ? tk(n(order.total)) : tk(due)}</td>
                </tr>
              </tbody>
            </table>
            {totalSaving > 0 && <p className="mt-2 text-right text-sm font-bold text-green-700">🎉 You saved {tk(totalSaving)} on this order</p>}
          </div>
        </div>

        {/* Notes & Tracking */}
        {customerNote(order.notes) && (
          <div className="mt-4 border-l-4 border-gray-300 pl-3 py-1">
            <p className="text-xs text-gray-400 font-bold uppercase mb-0.5">Customer Note</p>
            <p className="text-sm text-gray-600">{customerNote(order.notes)}</p>
          </div>
        )}

        {/* Parcel ID Highlight Section for Reseller/Wholesaler */}
        {(order.consignment_id || order.tracking_code) && (
          <div className="parcel-highlight mt-4 bg-gray-900 text-white rounded p-4 border-2 border-gray-900">
            <p className="text-xs uppercase tracking-wider text-gray-400 mb-1">📦 Parcel Information</p>
            {order.consignment_id && (
              <p className="text-lg font-bold tracking-wide">
                Parcel ID: {order.consignment_id}
              </p>
            )}
            {courierName && (
              <p className="text-xs text-gray-400 mt-1">
                Courier: {courierName}
              </p>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="mt-8 pt-3 border-t border-gray-200 text-center">
          <p className="text-xs text-gray-400">Thank you for shopping with {storeName}!</p>
        </div>
      </div>
    );
  }
);

PrintableInvoice.displayName = 'PrintableInvoice';

export default PrintableInvoice;
