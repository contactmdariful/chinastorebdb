import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { MessageCircle, Copy, ExternalLink, Check, Loader2, Send } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { sendOrderWhatsApp, whatsappCall } from '@/lib/whatsapp';
import { Order } from '@/types/database';
import { normalizeBdPhone } from '@/lib/metaPixel';
import { getPublicOrigin } from '@/lib/utils';
import { useSiteInfo } from '@/hooks/useSettings';
import { toast } from 'sonner';

interface WhatsAppInvoiceModalProps {
  order: Order | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const WhatsAppInvoiceModal = ({ order, open, onOpenChange }: WhatsAppInvoiceModalProps) => {
  const { data: siteInfo } = useSiteInfo();
  const storeName = siteInfo?.name_en || 'ChinaStoreBD';

  const invoiceUrl = useMemo(() => {
    if (!order) return '';
    return `${getPublicOrigin()}/invoice/${encodeURIComponent(order.order_number)}?k=${encodeURIComponent(order.id)}`;
  }, [order]);

  const defaultMessage = useMemo(() => {
    if (!order) return '';
    return `প্রিয় ${order.customer_name},
আপনার অর্ডার #${order.order_number} কনফার্ম হয়েছে।
মোট: ৳${order.total}
ইনভয়েস দেখুন: ${invoiceUrl}
ধন্যবাদ — ${storeName}`;
  }, [order, invoiceUrl, storeName]);

  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [sending, setSending] = useState(false);
  // The shop's linked WhatsApp (Settings → WhatsApp): when connected, the message goes out from the site in one click.
  const linked = useQuery({
    queryKey: ['whatsapp-ready'],
    queryFn: () => whatsappCall<{ ready: boolean }>({ action: 'ready' }).then((r) => r.ready).catch(() => false),
    enabled: open, staleTime: 30_000,
  });

  useEffect(() => {
    if (open && order) {
      setPhone(normalizeBdPhone(order.customer_phone));
      setMessage(defaultMessage);
      setCopiedLink(false);
      setCopiedMsg(false);
    }
  }, [open, order, defaultMessage]);

  if (!order) return null;

  const cleanedPhone = phone.replace(/\D/g, '');
  const waUrl = `https://wa.me/${cleanedPhone}?text=${encodeURIComponent(message)}`;

  const handleSend = () => {
    if (!cleanedPhone) {
      toast.error('Phone number required');
      return;
    }
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSendNow = async () => {
    if (!cleanedPhone) {
      toast.error('Phone number required');
      return;
    }
    setSending(true);
    try {
      await sendOrderWhatsApp(order.id, message, 'invoice', cleanedPhone);
      toast.success('Sent on WhatsApp');
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message || 'Not sent');
    } finally {
      setSending(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(invoiceUrl);
      setCopiedLink(true);
      toast.success('Invoice link copied');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopiedMsg(true);
      toast.success('Message copied');
      setTimeout(() => setCopiedMsg(false), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-green-600" />
            Send Invoice on WhatsApp
          </DialogTitle>
          <DialogDescription>
            Order #{order.order_number} — Edit message before sending
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="wa-phone">WhatsApp Number</Label>
            <Input
              id="wa-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="8801XXXXXXXXX"
              inputMode="tel"
            />
            <p className="text-xs text-muted-foreground">Format: country code + number, no spaces (e.g. 8801XXXXXXXXX)</p>
          </div>

          <div className="space-y-1.5">
            <Label>Invoice Link</Label>
            <div className="flex gap-2">
              <Input value={invoiceUrl} readOnly className="font-mono text-xs" />
              <Button type="button" variant="outline" size="icon" onClick={handleCopyLink}>
                {copiedLink ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
              </Button>
              <Button type="button" variant="outline" size="icon" asChild>
                <a href={invoiceUrl} target="_blank" rel="noopener noreferrer" aria-label="Open invoice">
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="wa-message">Message</Label>
              <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={handleCopyMessage}>
                {copiedMsg ? <Check className="h-3 w-3 mr-1 text-green-600" /> : <Copy className="h-3 w-3 mr-1" />}
                Copy
              </Button>
            </div>
            <Textarea
              id="wa-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={7}
              className="font-mono text-sm"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            {linked.data ? (
              <>
                <Button variant="outline" onClick={handleSend} className="gap-2">
                  <ExternalLink className="h-4 w-4" />
                  Open WhatsApp
                </Button>
                <Button onClick={handleSendNow} disabled={sending} className="bg-green-600 hover:bg-green-700 text-white gap-2">
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Send now
                </Button>
              </>
            ) : (
              <Button onClick={handleSend} className="bg-green-600 hover:bg-green-700 text-white gap-2">
                <MessageCircle className="h-4 w-4" />
                Send via WhatsApp
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default WhatsAppInvoiceModal;
