import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, KeyRound, Loader2, Save, Trash2, UsersRound } from 'lucide-react';
import { toast } from 'sonner';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import TwoFactorCard from '@/components/admin/security/TwoFactorCard';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useAdminProfile, useChangeOwnPassword, useOwnProfile, useUpdateOwnProfile, type OwnProfileUpdate } from '@/hooks/useAdminProfile';
import { prepareImageUpload } from '@/lib/prepareImageUpload';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';

const FIELDS: { key: keyof OwnProfileUpdate; label: string; placeholder?: string; multiline?: boolean; max: number; type?: string }[] = [
  { key: 'display_name', label: 'Full Name', max: 120 },
  { key: 'phone', label: 'Phone Number', placeholder: '01XXXXXXXXX', max: 50, type: 'tel' },
  { key: 'designation', label: 'Designation', placeholder: 'e.g. Store Manager', max: 120 },
  { key: 'emergency_contact', label: 'Emergency Contact', placeholder: 'Name or phone', max: 50 },
  { key: 'address', label: 'Address', multiline: true, max: 1000 },
  { key: 'notes', label: 'Notes', multiline: true, max: 2000 },
];

/** Every team member's own page: photo, details and password (Team → Members stays for admins). */
const MyProfile = () => {
  const { user, hasPermission } = useAuth();
  const { data: profile, isLoading, error } = useOwnProfile();
  const { name, role, initials } = useAdminProfile();
  const save = useUpdateOwnProfile();
  const changePassword = useChangeOwnPassword();

  const [form, setForm] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });

  useEffect(() => {
    if (!profile) return;
    setForm(Object.fromEntries(FIELDS.map((f) => [f.key, (f.key === 'display_name' ? profile.display_name || profile.full_name : profile[f.key]) || ''])));
  }, [profile]);

  const dirty = !!profile && FIELDS.some((f) => (form[f.key] ?? '') !== ((f.key === 'display_name' ? profile.display_name || profile.full_name : profile[f.key]) || ''));

  const onSave = () => {
    if (!form.display_name?.trim()) {
      toast.error('Name cannot be empty');
      return;
    }
    const changes: OwnProfileUpdate = {};
    for (const f of FIELDS) changes[f.key] = form[f.key]?.trim() || null;
    save.mutate(changes, {
      onSuccess: () => toast.success('Profile saved'),
      onError: (e: Error) => toast.error(e.message || 'Could not save the profile'),
    });
  };

  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file');
      return;
    }
    setUploading(true);
    try {
      const image = await prepareImageUpload(file);
      const path = `${user.id}/avatar-${Date.now()}.webp`;
      const { error: upErr } = await supabase.storage.from('team-avatars')
        .upload(path, image, { upsert: true, cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: 'image/webp' });
      if (upErr) throw upErr;
      const { data: { publicUrl } } = supabase.storage.from('team-avatars').getPublicUrl(path);
      await save.mutateAsync({ avatar_url: publicUrl });
      toast.success('Photo updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not upload the photo');
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = () => save.mutate({ avatar_url: null }, {
    onSuccess: () => toast.success('Photo removed'),
    onError: (e: Error) => toast.error(e.message),
  });

  const onPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.next.length < 6) return toast.error('New password must be at least 6 characters');
    if (pw.next !== pw.confirm) return toast.error('The two new passwords do not match');
    changePassword.mutate({ current_password: pw.current, new_password: pw.next }, {
      onSuccess: () => setPw({ current: '', next: '', confirm: '' }),
      onError: (err: Error) => toast.error(err.message || 'Could not change the password'),
    });
  };

  return (
    <AdminLayout>
      <AdminPageHeader title="My Profile" description="Your photo, contact details and password">
        {hasPermission('team.manage') && (
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link to="/admin/team"><UsersRound className="h-4 w-4" />Manage Team</Link>
          </Button>
        )}
      </AdminPageHeader>

      {error ? (
        <Card><CardContent className="py-10 text-center text-sm text-destructive">{(error as Error).message}</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-1">
            <CardContent className="flex flex-col items-center gap-3 pt-6 text-center">
              <div className="relative">
                <Avatar className="h-28 w-28 border">
                  {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt="" className="object-cover" />}
                  <AvatarFallback className="bg-primary/10 text-2xl font-semibold text-primary">{initials}</AvatarFallback>
                </Avatar>
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading || isLoading}
                  className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md hover:bg-primary/90 disabled:opacity-60"
                  aria-label="Change photo">
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                </button>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} />
              </div>
              {isLoading ? <Skeleton className="h-6 w-40" /> : <h2 className="text-lg font-semibold">{name}</h2>}
              <p className="text-sm text-muted-foreground break-all">{profile?.email || user?.email}</p>
              <div className="flex flex-wrap justify-center gap-1.5">
                <Badge variant="secondary">{role}</Badge>
                {profile?.designation && <Badge variant="outline">{profile.designation}</Badge>}
              </div>
              {profile?.avatar_url && (
                <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={removePhoto} disabled={save.isPending}>
                  <Trash2 className="h-3.5 w-3.5" />Remove photo
                </Button>
              )}
              <p className="text-xs text-muted-foreground">Your e-mail and role are changed by an admin in Team.</p>
            </CardContent>
          </Card>

          <div className="space-y-4 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Profile details</CardTitle>
                <CardDescription>Shown to your team in the admin panel.</CardDescription>
              </CardHeader>
              <CardContent>
                {isLoading ? <Skeleton className="h-64 w-full" /> : (
                  <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
                    {FIELDS.map((f) => (
                      <div key={f.key} className={f.multiline ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
                        <Label htmlFor={`p-${f.key}`}>{f.label}</Label>
                        {f.multiline ? (
                          <Textarea id={`p-${f.key}`} rows={2} maxLength={f.max} value={form[f.key] ?? ''} placeholder={f.placeholder}
                            onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))} />
                        ) : (
                          <Input id={`p-${f.key}`} type={f.type || 'text'} maxLength={f.max} value={form[f.key] ?? ''} placeholder={f.placeholder}
                            onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))} />
                        )}
                      </div>
                    ))}
                    <div className="sm:col-span-2 flex justify-end">
                      <Button type="submit" disabled={!dirty || save.isPending} className="gap-2">
                        {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                        Save Changes
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base"><KeyRound className="h-4 w-4" />Change password</CardTitle>
                <CardDescription>Enter your current password, then the new one twice.</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="grid grid-cols-1 gap-4 sm:grid-cols-3" onSubmit={onPassword}>
                  <div className="space-y-1.5">
                    <Label htmlFor="pw-current">Current password</Label>
                    <Input id="pw-current" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw((s) => ({ ...s, current: e.target.value }))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pw-new">New password</Label>
                    <Input id="pw-new" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw((s) => ({ ...s, next: e.target.value }))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pw-confirm">Repeat new password</Label>
                    <Input id="pw-confirm" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw((s) => ({ ...s, confirm: e.target.value }))} />
                  </div>
                  <div className="sm:col-span-3 flex justify-end">
                    <Button type="submit" variant="outline" disabled={!pw.current || !pw.next || changePassword.isPending} className="gap-2">
                      {changePassword.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Change Password
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
            <TwoFactorCard />
          </div>
        </div>
      )}
    </AdminLayout>
  );
};

export default MyProfile;
