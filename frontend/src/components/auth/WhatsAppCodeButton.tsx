import { useState } from 'react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { Loader2, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';

/** "SMS didn't arrive? Get the code on WhatsApp" — shown only when the shop's WhatsApp can send login codes. */
export default function WhatsAppCodeButton({ phone }: { phone: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('customer-auth', { body: { action: 'send-otp', phone, channel: 'whatsapp' } });
      if (error) {
        let msg = error.message;
        if (error instanceof FunctionsHttpError) { try { msg = (await error.context.json())?.error || msg; } catch { /* not JSON */ } }
        throw new Error(msg);
      }
      if (data?.sent) { setDone(true); toast.success('কোড আপনার WhatsApp-এ পাঠানো হয়েছে'); }
      else toast.error('WhatsApp-এ পাঠানো যায়নি। একটু পরে আবার চেষ্টা করুন।');
    } catch (e) {
      toast.error((e as Error).message || 'WhatsApp-এ পাঠানো যায়নি');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button type="button" variant="outline" className="w-full gap-2 font-bangla" onClick={send} disabled={busy || done}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4 text-green-600" />}
      {done ? 'WhatsApp-এ কোড পাঠানো হয়েছে' : 'SMS আসেনি? WhatsApp-এ কোড নিন'}
    </Button>
  );
}
