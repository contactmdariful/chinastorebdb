import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import AdminLayout from '@/components/admin/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useFooterSettings, useUpdateFooterSettings } from '@/hooks/useFooterSettings';
import { toast } from 'sonner';
import { Save } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import HomepageSectionsTab from '@/components/admin/content/HomepageSectionsTab';
import FooterLinksTab from '@/components/admin/content/FooterLinksTab';
import FooterDesignCard from '@/components/admin/content/FooterDesignCard';
import AnnouncementBarTab from '@/components/admin/content/AnnouncementBarTab';

const ContentManager = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') || 'homepage';

  const handleTabChange = (value: string) => {
    setSearchParams({ tab: value });
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Content Manager</h1>
          <p className="text-muted-foreground">Manage homepage sections, footer, and site content</p>
        </div>

        <Tabs value={currentTab} onValueChange={handleTabChange} className="space-y-4">
          <TabsList className="flex-wrap">
            <TabsTrigger value="homepage">Homepage Sections</TabsTrigger>
            <TabsTrigger value="announcement">Announcement Bar</TabsTrigger>
            <TabsTrigger value="footer">Footer Settings</TabsTrigger>
            <TabsTrigger value="footer-links">Footer Links</TabsTrigger>
          </TabsList>

          <TabsContent value="homepage">
            <HomepageSectionsTab />
          </TabsContent>

          <TabsContent value="announcement">
            <AnnouncementBarTab />
          </TabsContent>

          <TabsContent value="footer" className="space-y-6">
            <FooterDesignCard />
            <FooterSettingsTab />
          </TabsContent>

          <TabsContent value="footer-links">
            <FooterLinksTab />
          </TabsContent>
        </Tabs>
      </div>
    </AdminLayout>
  );
};

const FooterSettingsTab = () => {
  const { data: settings, isLoading } = useFooterSettings();
  const updateSettings = useUpdateFooterSettings();
  
  const [formData, setFormData] = useState({
    contact_phone: '',
    contact_email: '',
    contact_address: '',
    facebook_url: '',
    instagram_url: '',
    youtube_url: '',
    tiktok_url: '',
    whatsapp_number: '',
    whatsapp_message: '',
    copyright_text_en: '',
    about_text_en: '',
    payment_methods: '',
  });

  useEffect(() => {
    if (settings) {
      setFormData({
        contact_phone: settings.contact_phone || '',
        contact_email: settings.contact_email || '',
        contact_address: settings.contact_address || '',
        facebook_url: settings.facebook_url || '',
        instagram_url: settings.instagram_url || '',
        youtube_url: settings.youtube_url || '',
        tiktok_url: settings.tiktok_url || '',
        whatsapp_number: settings.whatsapp_number || '',
        whatsapp_message: (settings as any).whatsapp_message || '',
        copyright_text_en: settings.copyright_text_en || '',
        about_text_en: settings.about_text_en || '',
        payment_methods: settings.payment_methods || 'bKash,Nagad,COD',
      });
    }
  }, [settings]);

  const handleSave = async () => {
    try {
      await updateSettings.mutateAsync(formData);
      toast.success('Footer settings saved');
    } catch {
      toast.error('Failed to save settings');
    }
  };

  if (isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Footer Settings</CardTitle>
        <CardDescription>Manage footer contact information and social links</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Contact Info */}
        <div className="space-y-4">
          <h3 className="font-medium">Contact Information</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Phone</Label>
              <Input
                value={formData.contact_phone}
                onChange={(e) => setFormData({ ...formData, contact_phone: e.target.value })}
                placeholder="01700-000000"
              />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input
                type="email"
                value={formData.contact_email}
                onChange={(e) => setFormData({ ...formData, contact_email: e.target.value })}
                placeholder="info@example.com"
              />
            </div>
            <div className="space-y-2">
              <Label>WhatsApp Number</Label>
              <Input
                value={formData.whatsapp_number}
                onChange={(e) => setFormData({ ...formData, whatsapp_number: e.target.value })}
                placeholder="8801700000000"
              />
            </div>
            <div className="space-y-2">
              <Label>WhatsApp Pre-filled Message</Label>
              <Input
                value={formData.whatsapp_message}
                onChange={(e) => setFormData({ ...formData, whatsapp_message: e.target.value })}
                placeholder="Hi, I need help!"
              />
              <p className="text-xs text-muted-foreground">এই মেসেজটি WhatsApp বাটনে ক্লিক করলে অটো পূরণ হবে</p>
            </div>
            <div className="space-y-2">
              <Label>Address</Label>
              <Input
                value={formData.contact_address}
                onChange={(e) => setFormData({ ...formData, contact_address: e.target.value })}
                placeholder="Dhaka, Bangladesh"
              />
            </div>
          </div>
        </div>

        {/* Social Links */}
        <div className="space-y-4">
          <h3 className="font-medium">Social Media Links</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Facebook URL</Label>
              <Input
                value={formData.facebook_url}
                onChange={(e) => setFormData({ ...formData, facebook_url: e.target.value })}
                placeholder="https://facebook.com/..."
              />
            </div>
            <div className="space-y-2">
              <Label>Instagram URL</Label>
              <Input
                value={formData.instagram_url}
                onChange={(e) => setFormData({ ...formData, instagram_url: e.target.value })}
                placeholder="https://instagram.com/..."
              />
            </div>
            <div className="space-y-2">
              <Label>YouTube URL</Label>
              <Input
                value={formData.youtube_url}
                onChange={(e) => setFormData({ ...formData, youtube_url: e.target.value })}
                placeholder="https://youtube.com/..."
              />
            </div>
            <div className="space-y-2">
              <Label>TikTok URL</Label>
              <Input
                value={formData.tiktok_url}
                onChange={(e) => setFormData({ ...formData, tiktok_url: e.target.value })}
                placeholder="https://tiktok.com/..."
              />
            </div>
          </div>
        </div>

        {/* About & Copyright */}
        <div className="space-y-4">
          <h3 className="font-medium">About & Copyright</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>About Text</Label>
              <Input
                value={formData.about_text_en}
                onChange={(e) => setFormData({ ...formData, about_text_en: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Copyright</Label>
              <Input
                value={formData.copyright_text_en}
                onChange={(e) => setFormData({ ...formData, copyright_text_en: e.target.value })}
              />
            </div>
          </div>
        </div>

        <Button onClick={handleSave} disabled={updateSettings.isPending}>
          <Save className="h-4 w-4 mr-2" />
          Save Settings
        </Button>
      </CardContent>
    </Card>
  );
};

export default ContentManager;
