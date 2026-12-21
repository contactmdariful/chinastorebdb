import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';
import { AlertTriangle, CreditCard, Loader2 } from 'lucide-react';

interface AdvancePaymentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  amount: number;
  riskScore: number;
  onProceed: () => void;
  isProcessing: boolean;
}

const AdvancePaymentModal = ({
  open,
  onOpenChange,
  amount,
  riskScore,
  onProceed,
  isProcessing,
}: AdvancePaymentModalProps) => {
  const { t } = useLanguage();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-yellow-500" />
            অগ্রিম পেমেন্ট প্রয়োজন
          </DialogTitle>
          <DialogDescription>
            আপনার ডেলিভারি হিস্টোরির ভিত্তিতে অর্ডার নিশ্চিত করতে অগ্রিম পেমেন্ট প্রয়োজন।
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          <div className="p-4 bg-muted rounded-lg space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">ডেলিভারি রেটিং</span>
              <span className="font-medium text-yellow-600">{riskScore}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">অগ্রিম পেমেন্ট</span>
              <span className="font-semibold text-primary">
                {t('common.taka')}{amount}
              </span>
            </div>
          </div>

          <p className="text-sm text-muted-foreground">
            সফল পেমেন্টের পর আপনার অর্ডার স্বয়ংক্রিয়ভাবে নিশ্চিত হবে।
          </p>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
          >
            বাতিল
          </Button>
          <Button onClick={onProceed} disabled={isProcessing}>
            {isProcessing ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <CreditCard className="mr-2 h-4 w-4" />
            )}
            এখন পেমেন্ট করুন
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AdvancePaymentModal;
