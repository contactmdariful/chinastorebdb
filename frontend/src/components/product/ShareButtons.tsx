import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Facebook, Link2, Check, MessageCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

interface ShareButtonsProps {
  productName: string;
  productUrl: string;
}

const ShareButtons = ({ productName, productUrl }: ShareButtonsProps) => {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  
  const encodedUrl = encodeURIComponent(productUrl);
  
  const handleFacebookShare = () => {
    // Same window: in-app browsers (Facebook) block pop-ups and new tabs.
    window.location.assign(`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`);
  };
  
  const handleWhatsAppShare = () => {
    const message = `Check out this product: ${productName} - ${productUrl}`;
    window.location.assign(`https://wa.me/?text=${encodeURIComponent(message)}`);
  };
  
  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(productUrl);
      setCopied(true);
      toast.success('Link copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  };

  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-muted-foreground">{t('product.share')}:</span>
      <Button
        variant="outline"
        size="icon"
        className="h-8 w-8"
        onClick={handleFacebookShare}
        title="Share on Facebook"
        aria-label="Share on Facebook"
      >
        <Facebook className="h-4 w-4" />
      </Button>
      <Button
        variant="outline"
        size="icon"
        className="h-8 w-8"
        onClick={handleWhatsAppShare}
        title="Share on WhatsApp"
        aria-label="Share on WhatsApp"
      >
        <MessageCircle className="h-4 w-4" />
      </Button>
      <Button
        variant="outline"
        size="icon"
        className="h-8 w-8"
        onClick={handleCopyLink}
        title="Copy Link"
        aria-label="Copy product link"
      >
        {copied ? (
          <Check className="h-4 w-4 text-primary" />
        ) : (
          <Link2 className="h-4 w-4" />
        )}
      </Button>
    </div>
  );
};

export default ShareButtons;
