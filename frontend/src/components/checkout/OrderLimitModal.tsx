import { useState, useEffect } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Phone, MessageCircle, Clock } from 'lucide-react';
import { useFooterSettings } from '@/hooks/useFooterSettings';

interface OrderLimitModalProps {
  open: boolean;
  onClose: () => void;
  earliestRetryAt?: string | null;
  timeWindowHours?: number;
  maxOrders?: number;
}

const OrderLimitModal = ({ open, onClose, earliestRetryAt, timeWindowHours = 24, maxOrders = 1 }: OrderLimitModalProps) => {
  const { data: footerSettings } = useFooterSettings();
  const [timeLeft, setTimeLeft] = useState({ hours: 0, minutes: 0, seconds: 0 });

  const contactPhone = footerSettings?.contact_phone || '';
  const whatsappNumber = footerSettings?.whatsapp_number || '';

  useEffect(() => {
    if (!open) return;

    const targetTime = earliestRetryAt
      ? new Date(earliestRetryAt).getTime()
      : Date.now() + timeWindowHours * 3600000;

    const updateTimer = () => {
      const diff = Math.max(0, targetTime - Date.now());
      const hours = Math.floor(diff / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);
      setTimeLeft({ hours, minutes, seconds });
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [open, earliestRetryAt, timeWindowHours]);

  const pad = (n: number) => String(n).padStart(2, '0');

  const whatsappMessage = encodeURIComponent(
    `আমি অর্ডার করতে চাই কিন্তু অর্ডার লিমিট হয়ে গেছে। অনুগ্রহ করে সাহায্য করুন।`
  );

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl border-destructive/30">
        {/* Header */}
        <div className="bg-destructive/10 p-6 text-center border-b border-destructive/20">
          <div className="w-16 h-16 mx-auto mb-3 rounded-full bg-destructive/15 flex items-center justify-center">
            <AlertTriangle className="h-8 w-8 text-destructive" />
          </div>
          <h2 className="text-xl font-bold text-destructive">
            অর্ডার সীমা অতিক্রম!
          </h2>
          <p className="text-sm text-foreground/70 mt-2">
            আপনি গত {timeWindowHours} ঘণ্টায় সর্বোচ্চ {maxOrders} টি অর্ডার করেছেন।
          </p>
        </div>

        {/* Countdown */}
        <div className="px-6 pt-5 pb-3">
          <div className="flex items-center justify-center gap-2 mb-2">
            <Clock className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground font-medium">পুনরায় অর্ডার করতে পারবেন</span>
          </div>
          <div className="flex items-center justify-center gap-3">
            {[
              { value: timeLeft.hours, label: 'ঘণ্টা' },
              { value: timeLeft.minutes, label: 'মিনিট' },
              { value: timeLeft.seconds, label: 'সেকেন্ড' },
            ].map((unit, i) => (
              <div key={i} className="flex flex-col items-center">
                <div className="w-16 h-16 rounded-xl bg-foreground/5 border-2 border-foreground/10 flex items-center justify-center">
                  <span className="text-2xl font-bold font-mono text-foreground">
                    {pad(unit.value)}
                  </span>
                </div>
                <span className="text-[10px] text-muted-foreground mt-1 font-medium">{unit.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Contact Section */}
        <div className="px-6 pb-6 space-y-3">
          <p className="text-center text-sm text-foreground/70">
            এখনই অর্ডার করতে চাইলে সরাসরি যোগাযোগ করুন
          </p>

          <div className="grid grid-cols-1 gap-2">
            {contactPhone && (
              <Button
                asChild
                className="w-full h-12 text-base font-semibold"
                size="lg"
              >
                <a href={`tel:${contactPhone}`}>
                  <Phone className="h-5 w-5 mr-2" />
                  কল করুন — {contactPhone}
                </a>
              </Button>
            )}

            {whatsappNumber && (
              <Button
                asChild
                variant="outline"
                className="w-full h-12 text-base font-semibold border-primary text-primary hover:bg-primary/5"
                size="lg"
              >
                <a
                  href={`https://wa.me/${whatsappNumber.replace(/\D/g, '')}?text=${whatsappMessage}`}
                  rel="noopener"
                >
                  <MessageCircle className="h-5 w-5 mr-2" />
                  WhatsApp-এ মেসেজ করুন
                </a>
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default OrderLimitModal;
