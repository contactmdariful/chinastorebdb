import type { ReactNode } from 'react';
import { ExternalLink, Loader2, Save } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

export const Field = ({ id, label, value, placeholder, ok, help, onChange, type = 'text' }: {
  id: string; label: string; value: string; placeholder: string; ok: boolean; help: string; onChange: (v: string) => void; type?: string;
}) => (
  <div className="space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    <Input id={id} type={type} value={value} placeholder={placeholder} autoComplete="off" aria-invalid={!ok}
      onChange={(e) => onChange(e.target.value.trim())} />
    <p className={ok ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>{help}</p>
  </div>
);

/** One page = one card: an on/off switch, the fields, Save. Nothing runs on the storefront until it is on and an ID is saved. */
export function TrackingCard({ title, description, enabled, onEnabled, switchTitle, switchLabel, busy, onSave, link, children }: {
  title: string; description: string; enabled: boolean; onEnabled: (v: boolean) => void; switchTitle: string; switchLabel: string;
  busy: boolean; onSave: () => void; link: { href: string; text: string }; children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-center justify-between gap-3 rounded-lg border p-4">
          <div>
            <p className="font-medium">{switchTitle}</p>
            <p className="text-sm text-muted-foreground">{enabled ? 'On. Saved changes reach the storefront within a minute' : 'Off. Nothing is loaded or sent'}</p>
          </div>
          <Switch checked={enabled} onCheckedChange={onEnabled} aria-label={switchLabel} />
        </div>
        {children}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a href={link.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
            {link.text} <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Button onClick={onSave} disabled={busy} className="gap-2">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
