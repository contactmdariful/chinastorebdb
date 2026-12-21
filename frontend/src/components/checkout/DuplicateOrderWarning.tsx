import { AlertTriangle, Info, Phone, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DuplicateProduct, getStatusBengali } from '@/hooks/useDuplicateOrderCheck';
import { useFooterSettings } from '@/hooks/useFooterSettings';

interface Props {
  duplicateProducts: DuplicateProduct[];
}

const DuplicateOrderWarning = ({ duplicateProducts }: Props) => {
  const { data: footerSettings } = useFooterSettings();

  if (duplicateProducts.length === 0) return null;

  const phone = footerSettings?.contact_phone || '';
  const cleanPhone = phone.replace(/[^\d+]/g, '');
  const waRaw = footerSettings?.whatsapp_number || cleanPhone;
  const waNumber = waRaw.replace(/[^\d]/g, '');
  const waMessage = encodeURIComponent('আমি একটি অর্ডার সম্পর্কে জানতে চাই।');

  const activeDuplicates = duplicateProducts.filter((dp) => dp.warningType === 'active');
  const cancelledDuplicates = duplicateProducts.filter((dp) => dp.warningType === 'cancelled');

  return (
    <div className="mt-3 space-y-3">
      {/* Active order warning (amber) */}
      {activeDuplicates.length > 0 && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 rounded-lg">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1 space-y-2">
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                ⚠️ আপনি এই পণ্যটি আগেই অর্ডার করেছেন!
              </p>

              <div className="space-y-1">
                {activeDuplicates.map((dp, i) => (
                  <div key={i} className="text-xs text-amber-700 dark:text-amber-400 bg-amber-100/60 dark:bg-amber-900/30 rounded px-2 py-1">
                    <span className="font-medium">{dp.productName}</span>
                    <span className="text-amber-600 dark:text-amber-500">
                      {' '}— অর্ডার #{dp.orderNumber} — স্ট্যাটাস: {getStatusBengali(dp.status)}
                    </span>
                  </div>
                ))}
              </div>

              <p className="text-xs text-amber-700 dark:text-amber-400">
                একই পণ্য আবার অর্ডার করলে ডুপ্লিকেট ডেলিভারি, রিটার্ন ঝুঁকি এবং অতিরিক্ত খরচ হতে পারে।
              </p>
              <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                আবার অর্ডার করতে চাইলে আগে আমাদের সাথে যোগাযোগ করুন:
              </p>

              {phone && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <Button type="button" variant="outline" size="sm" className="border-amber-400 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs h-8" asChild>
                    <a href={`tel:${cleanPhone}`}>
                      <Phone className="h-3.5 w-3.5 mr-1.5" />
                      কল করুন
                    </a>
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="border-green-400 text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/50 text-xs h-8" asChild>
                    <a href={`https://wa.me/${waNumber}?text=${waMessage}`} rel="noopener">
                      <MessageCircle className="h-3.5 w-3.5 mr-1.5" />
                      WhatsApp
                    </a>
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cancelled/returned caution (blue/slate) */}
      {cancelledDuplicates.length > 0 && (
        <div className="p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-300 dark:border-blue-700 rounded-lg">
          <div className="flex items-start gap-2">
            <Info className="h-5 w-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1 space-y-2">
              <p className="text-sm font-semibold text-blue-800 dark:text-blue-300">
                ℹ️ আপনি এই পণ্যটি আগে অর্ডার করেছিলেন কিন্তু গ্রহণ করেননি
              </p>

              <div className="space-y-1">
                {cancelledDuplicates.map((dp, i) => (
                  <div key={i} className="text-xs text-blue-700 dark:text-blue-400 bg-blue-100/60 dark:bg-blue-900/30 rounded px-2 py-1">
                    <span className="font-medium">{dp.productName}</span>
                    <span className="text-blue-600 dark:text-blue-500">
                      {' '}— অর্ডার #{dp.orderNumber} — স্ট্যাটাস: {getStatusBengali(dp.status)}
                    </span>
                  </div>
                ))}
              </div>

              <p className="text-xs text-blue-700 dark:text-blue-400">
                আবার অর্ডার করলে অবশ্যই পণ্যটি গ্রহণ করুন। বারবার ক্যান্সেল বা রিটার্ন করলে ভবিষ্যতে অর্ডার সীমাবদ্ধ হতে পারে।
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DuplicateOrderWarning;
