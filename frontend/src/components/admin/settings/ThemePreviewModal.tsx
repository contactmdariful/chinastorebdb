import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ThemeConfig } from '@/hooks/useThemeSettings';
import { ShoppingCart, Heart, Star, Search, Menu, User, Check } from 'lucide-react';

interface ThemePreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preset: {
    name: string;
    nameBn: string;
    description: string;
    theme: ThemeConfig;
  } | null;
  onApply: () => void;
}

const ThemePreviewModal = ({ open, onOpenChange, preset, onApply }: ThemePreviewModalProps) => {
  if (!preset) return null;

  const { theme } = preset;

  const getStyle = (type: 'bg' | 'text' | 'border', colorKey: keyof ThemeConfig) => {
    const value = theme[colorKey] as string;
    if (type === 'bg') return { backgroundColor: `hsl(${value})` };
    if (type === 'text') return { color: `hsl(${value})` };
    if (type === 'border') return { borderColor: `hsl(${value})` };
    return {};
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-0">
        <DialogHeader className="p-6 pb-0">
          <DialogTitle className="flex items-center gap-3">
            <div className="flex gap-1">
              <div className="w-4 h-4 rounded-full" style={getStyle('bg', 'primary')} />
              <div className="w-4 h-4 rounded-full" style={getStyle('bg', 'accent')} />
              <div className="w-4 h-4 rounded-full" style={getStyle('bg', 'secondary')} />
            </div>
            {preset.nameBn} - {preset.name}
          </DialogTitle>
          <DialogDescription>{preset.description}</DialogDescription>
        </DialogHeader>

        {/* Preview Container */}
        <div 
          className="m-6 rounded-lg overflow-hidden border"
          style={{ 
            ...getStyle('bg', 'background'),
            ...getStyle('border', 'border'),
            fontFamily: `'${theme.fontFamily}', sans-serif`
          }}
        >
          {/* Header Preview */}
          <div 
            className="p-4 border-b flex items-center justify-between"
            style={{ ...getStyle('bg', 'card'), ...getStyle('border', 'border') }}
          >
            <div className="flex items-center gap-4">
              <Menu className="h-5 w-5" style={getStyle('text', 'foreground')} />
              <span 
                className="text-xl font-bold"
                style={{ 
                  ...getStyle('text', 'primary'),
                  fontFamily: `'${theme.headingFont}', sans-serif`
                }}
              >
                কিডস ফ্যাশন
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div 
                className="flex items-center gap-2 px-3 py-1.5 rounded-full"
                style={getStyle('bg', 'muted')}
              >
                <Search className="h-4 w-4" style={getStyle('text', 'foreground')} />
                <span className="text-sm" style={getStyle('text', 'foreground')}>Search...</span>
              </div>
              <Heart className="h-5 w-5" style={getStyle('text', 'foreground')} />
              <ShoppingCart className="h-5 w-5" style={getStyle('text', 'foreground')} />
              <User className="h-5 w-5" style={getStyle('text', 'foreground')} />
            </div>
          </div>

          {/* Hero Section */}
          <div 
            className="p-8 text-center"
            style={getStyle('bg', 'primary')}
          >
            <h1 
              className="text-2xl font-bold text-white mb-2"
              style={{ fontFamily: `'${theme.headingFont}', sans-serif` }}
            >
              নতুন কালেকশন এসেছে!
            </h1>
            <p className="text-white/80 mb-4">সেরা কিডস ফ্যাশন এখানে</p>
            <button 
              className="px-6 py-2 rounded-lg font-medium"
              style={{ 
                backgroundColor: 'white',
                color: `hsl(${theme.primary})`
              }}
            >
              এখনই দেখুন
            </button>
          </div>

          {/* Products Grid */}
          <div className="p-6 grid grid-cols-3 gap-4">
            {[
              { name: 'কিডস টি-শার্ট', price: '৳450', badge: 'New' },
              { name: 'ফ্লোরাল ড্রেস', price: '৳890', badge: 'Sale' },
              { name: 'ডেনিম জ্যাকেট', price: '৳1,250', badge: null },
            ].map((product, i) => (
              <div 
                key={i}
                className="rounded-lg overflow-hidden border"
                style={{ ...getStyle('bg', 'card'), ...getStyle('border', 'border') }}
              >
                <div 
                  className="h-24 relative"
                  style={getStyle('bg', 'muted')}
                >
                  {product.badge && (
                    <span 
                      className="absolute top-2 left-2 px-2 py-0.5 text-xs rounded-full text-white"
                      style={getStyle('bg', product.badge === 'Sale' ? 'accent' : 'primary')}
                    >
                      {product.badge}
                    </span>
                  )}
                </div>
                <div className="p-3">
                  <h3 
                    className="font-medium text-sm"
                    style={{ 
                      ...getStyle('text', 'foreground'),
                      fontFamily: `'${theme.headingFont}', sans-serif`
                    }}
                  >
                    {product.name}
                  </h3>
                  <div className="flex items-center gap-1 my-1">
                    {[1,2,3,4,5].map(s => (
                      <Star key={s} className="h-3 w-3 fill-current" style={{ color: '#fbbf24' }} />
                    ))}
                  </div>
                  <p className="font-bold" style={getStyle('text', 'primary')}>{product.price}</p>
                  <button 
                    className="w-full mt-2 py-1.5 rounded text-sm text-white"
                    style={getStyle('bg', 'primary')}
                  >
                    কার্টে যোগ করুন
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* UI Elements Preview */}
          <div 
            className="p-6 border-t space-y-4"
            style={getStyle('border', 'border')}
          >
            <h3 
              className="font-semibold"
              style={{ 
                ...getStyle('text', 'foreground'),
                fontFamily: `'${theme.headingFont}', sans-serif`
              }}
            >
              UI Elements
            </h3>
            
            {/* Buttons */}
            <div className="flex flex-wrap gap-2">
              <button 
                className="px-4 py-2 rounded-lg text-sm font-medium text-white"
                style={getStyle('bg', 'primary')}
              >
                Primary
              </button>
              <button 
                className="px-4 py-2 rounded-lg text-sm font-medium"
                style={{ ...getStyle('bg', 'secondary'), ...getStyle('text', 'foreground') }}
              >
                Secondary
              </button>
              <button 
                className="px-4 py-2 rounded-lg text-sm font-medium text-white"
                style={getStyle('bg', 'accent')}
              >
                Accent
              </button>
              <button 
                className="px-4 py-2 rounded-lg text-sm font-medium border"
                style={{ 
                  ...getStyle('border', 'border'),
                  ...getStyle('text', 'foreground'),
                  backgroundColor: 'transparent'
                }}
              >
                Outline
              </button>
            </div>

            {/* Badges */}
            <div className="flex flex-wrap gap-2">
              <span 
                className="px-2 py-0.5 rounded-full text-xs text-white"
                style={getStyle('bg', 'primary')}
              >
                Primary Badge
              </span>
              <span 
                className="px-2 py-0.5 rounded-full text-xs text-white"
                style={getStyle('bg', 'accent')}
              >
                Accent Badge
              </span>
              <span 
                className="px-2 py-0.5 rounded-full text-xs"
                style={{ ...getStyle('bg', 'muted'), ...getStyle('text', 'foreground') }}
              >
                Muted Badge
              </span>
            </div>

            {/* Input */}
            <div className="flex gap-2 max-w-sm">
              <input 
                type="text"
                placeholder="ইনপুট ফিল্ড..."
                className="flex-1 px-3 py-2 rounded-lg border text-sm"
                style={{ 
                  ...getStyle('bg', 'background'),
                  ...getStyle('border', 'border'),
                  ...getStyle('text', 'foreground')
                }}
              />
              <button 
                className="px-4 py-2 rounded-lg text-sm font-medium text-white"
                style={getStyle('bg', 'primary')}
              >
                Submit
              </button>
            </div>

            {/* Card */}
            <div 
              className="p-4 rounded-lg border max-w-sm"
              style={{ ...getStyle('bg', 'card'), ...getStyle('border', 'border') }}
            >
              <h4 
                className="font-semibold mb-1"
                style={{ 
                  ...getStyle('text', 'foreground'),
                  fontFamily: `'${theme.headingFont}', sans-serif`
                }}
              >
                কার্ড শিরোনাম
              </h4>
              <p 
                className="text-sm opacity-70"
                style={getStyle('text', 'foreground')}
              >
                এটি একটি কার্ড উদাহরণ। এখানে বিভিন্ন তথ্য দেখানো যাবে।
              </p>
            </div>

            {/* Typography */}
            <div className="space-y-1">
              <h2 
                className="text-xl font-bold"
                style={{ 
                  ...getStyle('text', 'foreground'),
                  fontFamily: `'${theme.headingFont}', sans-serif`
                }}
              >
                হেডিং ফন্ট: {theme.headingFont}
              </h2>
              <p style={getStyle('text', 'foreground')}>
                বডি ফন্ট: {theme.fontFamily} - এটি সাধারণ টেক্সট দেখতে কেমন হবে।
              </p>
            </div>
          </div>

          {/* Footer Preview */}
          <div 
            className="p-4 border-t text-center text-sm"
            style={{ 
              ...getStyle('bg', 'muted'),
              ...getStyle('border', 'border'),
              ...getStyle('text', 'foreground')
            }}
          >
            © ২০২৫ কিডস ফ্যাশন - সকল স্বত্ব সংরক্ষিত
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex justify-end gap-3 p-6 pt-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            বাতিল
          </Button>
          <Button onClick={onApply}>
            <Check className="mr-2 h-4 w-4" />
            এই থিম প্রয়োগ করুন
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ThemePreviewModal;
