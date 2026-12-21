import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2, User, MapPin, Save } from 'lucide-react';

interface Profile {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  area: string | null;
}

interface ProfileTabProps {
  session: any;
}

const ProfileTab = ({ session }: ProfileTabProps) => {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    address: '',
    city: '',
    area: '',
  });

  useEffect(() => {
    fetchProfile();
  }, [session]);

  const fetchProfile = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('customer-auth', {
        body: { action: 'get-profile' },
      });
      if (error) throw error;
      if (data?.profile) {
        setProfile(data.profile);
        setForm({
          name: data.profile.name || '',
          email: data.profile.email || '',
          address: data.profile.address || '',
          city: data.profile.city || '',
          area: data.profile.area || '',
        });
      }
    } catch (err) {
      console.error('Failed to fetch profile:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (!form.name.trim() || form.name.trim().length < 2) {
      toast.error('Name must be at least 2 characters');
      return;
    }
    setIsSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('customer-auth', {
        body: {
          action: 'update-profile',
          name: form.name,
          email: form.email,
          address: form.address,
          city: form.city,
          area: form.area,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast.success('Profile updated successfully!');
      fetchProfile();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update profile');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Personal Info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <User className="h-5 w-5" />
            Personal Information
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Full Name</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="Your name"
            />
          </div>
          <div className="space-y-2">
            <Label>Phone Number</Label>
            <Input value={profile?.phone || ''} disabled className="bg-muted" />
            <p className="text-xs text-muted-foreground">Phone number cannot be changed</p>
          </div>
          <div className="space-y-2">
            <Label>Email (Optional)</Label>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm(f => ({ ...f, email: e.target.value }))}
              placeholder="your@email.com"
            />
          </div>
        </CardContent>
      </Card>

      {/* Address */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <MapPin className="h-5 w-5" />
            Delivery Address
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Full Address</Label>
            <Textarea
              value={form.address}
              onChange={(e) => setForm(f => ({ ...f, address: e.target.value }))}
              placeholder="House, Road, Area"
              className="min-h-[80px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>City</Label>
              <Input
                value={form.city}
                onChange={(e) => setForm(f => ({ ...f, city: e.target.value }))}
                placeholder="Dhaka"
              />
            </div>
            <div className="space-y-2">
              <Label>Area</Label>
              <Input
                value={form.area}
                onChange={(e) => setForm(f => ({ ...f, area: e.target.value }))}
                placeholder="Mirpur"
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">This address will auto-fill at checkout</p>
        </CardContent>
      </Card>

      <Button onClick={handleSave} disabled={isSaving} className="w-full">
        {isSaving ? (
          <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Saving...</>
        ) : (
          <><Save className="h-4 w-4 mr-2" />Save Changes</>
        )}
      </Button>
    </div>
  );
};

export default ProfileTab;
