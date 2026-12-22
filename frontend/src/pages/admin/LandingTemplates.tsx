import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import Render from '@/components/landing/v2/Render';
import { ScaledPreview, MOCK_PRODUCT } from '@/components/landing/editor/TemplatePreview';
import { BLANK_TEMPLATE, TEMPLATES, contentFromTemplate } from '@/lib/lp/presets';

/** Template gallery: look at every starting design, then start a page from it. */
export default function LandingTemplates() {
  const nav = useNavigate();
  const [full, setFull] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const use = (key: string) => nav(`/admin/landing-pages?new=1&tpl=${key}`);
  return (
    <AdminLayout>
      <AdminPageHeader title="Landing page templates" description="Every template can be fully edited after you start a page from it." />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {[...TEMPLATES, BLANK_TEMPLATE].map((t) => (
          <div key={t.key} className="overflow-hidden rounded-xl border bg-card">
            <ScaledPreview content={contentFromTemplate(t.key)} product={MOCK_PRODUCT} height={260} className="border-b" />
            <div className="space-y-2 p-3">
              <div><p className="font-semibold">{t.name}</p><p className="line-clamp-2 text-xs text-muted-foreground">{t.description}</p></div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="h-8 flex-1" onClick={() => setFull(t.key)}>Preview</Button>
                <Button size="sm" className="h-8 flex-1" onClick={() => use(t.key)}>Use</Button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <Dialog open={!!full} onOpenChange={(o) => !o && setFull(null)}>
        <DialogContent className="flex max-h-[94vh] max-w-5xl flex-col">
          <DialogHeader><DialogTitle className="flex flex-wrap items-center gap-2 pr-6 sm:gap-3">Preview
            <span className="flex gap-1"><Button size="sm" variant={mobile ? 'outline' : 'default'} onClick={() => setMobile(false)}>Desktop</Button><Button size="sm" variant={mobile ? 'default' : 'outline'} onClick={() => setMobile(true)}>Mobile</Button></span>
            <Button size="sm" className="ml-auto" onClick={() => full && use(full)}>Use this template</Button></DialogTitle></DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border bg-muted/40 p-2">
            {full && <div style={{ width: mobile ? 390 : '100%', margin: '0 auto' }}><Render content={contentFromTemplate(full)} product={MOCK_PRODUCT} /></div>}
          </div>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
