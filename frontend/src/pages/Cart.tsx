import { Link } from 'react-router-dom';
import { ShoppingCart, Trash2, Plus, Minus, ShoppingBag, Cpu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { lineTotal } from '@/lib/quantityTiers';
import { useCart } from '@/contexts/CartContext';
import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import DeliveryChargeNote from '@/components/common/DeliveryChargeNote';
import { getOptimizedImageUrl } from '@/lib/imageUtils';


const Cart = () => {
  const { items, removeItem, updateQuantity, getCartTotal, clearCart, setCheckoutOpen } = useCart();
  const cartTotal = getCartTotal();

  return (
    <Layout>
      <SEOHead title="Shopping Cart - ChinaStoreBD" canonicalPath="/cart" noindex />
      <div className="page-header-minimal">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <h1 className="font-bold text-foreground flex items-center gap-3">
            <ShoppingCart className="h-6 w-6 text-primary" />
            Shopping Cart
            {items.length > 0 && (
              <span className="text-base font-normal text-muted-foreground">({items.length} items)</span>
            )}
          </h1>
        </div>
      </div>
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 min-h-[60vh]">

        {items.length > 0 ? (
          <>
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={`${item.productId}-${item.size}-${item.color || ''}`}
                  className="flex gap-3 p-3 rounded-xl border border-border bg-card hover:shadow-md transition-shadow"
                >
                  {item.imageUrl ? (
                    <img
                      src={getOptimizedImageUrl(item.imageUrl, 160)}
                      alt={item.productName}
                      className="w-20 h-20 object-cover rounded-lg border shrink-0"
                      loading="lazy"
                      decoding="async"
                      width={80}
                      height={80}
                    />
                  ) : (
                    <div className="w-20 h-20 bg-muted rounded-lg border flex items-center justify-center shrink-0">
                      <Cpu className="h-8 w-8 text-muted-foreground/30" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-1">
                    <h3 className="font-medium text-sm line-clamp-2">{item.productName}</h3>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span>Variant: {item.size}</span>
                      {item.color && (
                        <span className="flex items-center gap-1">
                          <span
                            className="w-3 h-3 rounded-full border"
                            style={{ backgroundColor: item.colorHex || '#ccc' }}
                          />
                          {item.color}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center border rounded-lg bg-background">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => updateQuantity(item.productId, item.size, item.quantity - 1, item.color)}
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="w-8 text-center text-sm font-medium">{item.quantity}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => updateQuantity(item.productId, item.size, item.quantity + 1, item.color)}
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                      <span className="font-bold text-primary">৳{lineTotal(item)}</span>
                    </div>
                  </div>

                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0 self-start"
                    onClick={() => removeItem(item.productId, item.size, item.color)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between mt-2">
              <Link
                to="/shop"
                className="text-xs font-medium text-primary hover:underline"
              >
                ← Continue Shopping
              </Link>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-muted-foreground hover:text-destructive"
                onClick={clearCart}
              >
                Clear All
              </Button>
            </div>

            {/* Checkout bar — navy gradient on mobile */}
            <div className="fixed bottom-[calc(6.25rem+env(safe-area-inset-bottom,0px))] left-0 right-0 z-40 bg-background/95 backdrop-blur-xl border-t border-border shadow-[0_-4px_20px_-4px_hsl(230_40%_14%/0.1)] p-4 md:static md:mt-6 md:bg-card md:border md:border-border md:rounded-2xl md:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="text-xl font-bold text-foreground">৳{cartTotal}</span>
              </div>
              <div className="mb-3">
                <DeliveryChargeNote subtotal={cartTotal} variant="summary" />
              </div>
              <Button className="w-full h-12 rounded-full font-bold" size="lg" onClick={() => setCheckoutOpen(true)}>
                Proceed to Checkout
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mb-4">
              <ShoppingBag className="h-10 w-10 text-primary" />
            </div>
            <h2 className="text-lg font-semibold mb-1">Your cart is empty</h2>
            <p className="text-muted-foreground text-sm mb-6">Add your favorite products</p>
            <Link to="/shop">
              <Button className="brand-gradient border-0 text-white">Start Shopping</Button>
            </Link>
          </div>
        )}
      </div>
    </Layout>
  );
};

export default Cart;
