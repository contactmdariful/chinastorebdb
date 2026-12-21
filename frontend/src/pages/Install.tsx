import { Download, Smartphone, Wifi, Zap, CheckCircle2, Share, PlusSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';

const Install = () => {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isAndroid = /Android/.test(navigator.userAgent);

  return (
    <Layout>
      <SEOHead title="Install App - ChinaStoreBD" canonicalPath="/install" noindex />
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
        <div className="max-w-lg w-full text-center space-y-8">
          {/* App Icon */}
          <div className="flex justify-center">
            <div className="h-24 w-24 rounded-3xl bg-primary/10 flex items-center justify-center shadow-lg">
              <img src="/pwa-512x512.png" alt="ChinaStoreBD" className="h-20 w-20 rounded-2xl" />
            </div>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              ChinaStoreBD অ্যাপ ইনস্টল করুন
            </h1>
            <p className="text-muted-foreground text-lg">
              ব্রাউজার থেকেই সরাসরি আপনার ফোনে ইনস্টল করুন — কোনো Play Store বা App Store দরকার নেই!
            </p>
          </div>

          {/* Features */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-card border border-border">
              <Zap className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-sm text-foreground">দ্রুত লোডিং</p>
                <p className="text-xs text-muted-foreground">অ্যাপের মতো ফাস্ট</p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-4 rounded-xl bg-card border border-border">
              <Wifi className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-sm text-foreground">অফলাইন সাপোর্ট</p>
                <p className="text-xs text-muted-foreground">ক্যাশ থেকে চলবে</p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-4 rounded-xl bg-card border border-border">
              <Smartphone className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-sm text-foreground">হোম স্ক্রিনে</p>
                <p className="text-xs text-muted-foreground">আসল অ্যাপের মতো</p>
              </div>
            </div>
          </div>

          {/* Install Action */}
          {isInstalled ? (
            <div className="flex items-center justify-center gap-2 text-primary bg-primary/10 p-4 rounded-xl">
              <CheckCircle2 className="h-5 w-5" />
              <span className="font-semibold">অ্যাপটি ইতোমধ্যে ইনস্টল করা আছে!</span>
            </div>
          ) : isInstallable ? (
            <Button size="lg" onClick={install} className="w-full text-lg h-14 gap-3">
              <Download className="h-5 w-5" />
              এখনই ইনস্টল করুন
            </Button>
          ) : (
            <div className="space-y-4 text-left bg-card border border-border rounded-xl p-6">
              <h3 className="font-bold text-foreground text-center">কিভাবে ইনস্টল করবেন</h3>
              {isIOS ? (
                <ol className="space-y-3 text-sm text-muted-foreground">
                  <li className="flex items-start gap-3">
                    <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold shrink-0">1</span>
                    <span>Safari-এ নিচে <Share className="h-4 w-4 inline" /> (Share) বাটনে ট্যাপ করুন</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold shrink-0">2</span>
                    <span><PlusSquare className="h-4 w-4 inline" /> "Add to Home Screen" সিলেক্ট করুন</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold shrink-0">3</span>
                    <span>"Add" ট্যাপ করুন — ব্যাস, হোম স্ক্রিনে চলে যাবে!</span>
                  </li>
                </ol>
              ) : (
                <ol className="space-y-3 text-sm text-muted-foreground">
                  <li className="flex items-start gap-3">
                    <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold shrink-0">1</span>
                    <span>Chrome ব্রাউজারে এই পেজটি ওপেন করুন</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold shrink-0">2</span>
                    <span>উপরে ⋮ মেনুতে ট্যাপ করুন → "Install app" বা "Add to Home screen"</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold shrink-0">3</span>
                    <span>"Install" ট্যাপ করুন — অ্যাপ হোম স্ক্রিনে যোগ হয়ে যাবে!</span>
                  </li>
                </ol>
              )}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
};

export default Install;
