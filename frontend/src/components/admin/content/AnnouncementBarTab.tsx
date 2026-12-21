import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Slider } from '@/components/ui/slider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Save, Loader2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useAnnouncementBar, useUpdateAnnouncementBar } from '@/hooks/useAnnouncementBar';
import { toast } from 'sonner';

const AnnouncementBarTab = () => {
  const { data: config, isLoading } = useAnnouncementBar();
  const updateConfig = useUpdateAnnouncementBar();

  const [text, setText] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [icon, setIcon] = useState('truck');
  const [scrollSpeed, setScrollSpeed] = useState(8);

  useEffect(() => {
    if (config) {
      setText(config.text || '');
      setIsActive(config.is_active ?? true);
      setIcon(config.icon || 'truck');
      setScrollSpeed(config.scroll_speed ?? 8);
    }
  }, [config]);

  const handleSave = async () => {
    try {
      await updateConfig.mutateAsync({ text, is_active: isActive, icon, scroll_speed: scrollSpeed });
      toast.success('Announcement bar settings saved');
    } catch {
      toast.error('Failed to save settings');
    }
  };

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Announcement Bar</CardTitle>
        <CardDescription>
          Manage the top bar announcement text shown on the header
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between">
          <Label htmlFor="announcement-active">Show Announcement Bar</Label>
          <Switch
            id="announcement-active"
            checked={isActive}
            onCheckedChange={setIsActive}
          />
        </div>

        <div className="space-y-2">
          <Label>Announcement Text</Label>
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="🚚 Free delivery on orders over ৳500"
          />
          <p className="text-xs text-muted-foreground">
            You can use emojis like 🚚 📞 🎉 in the text
          </p>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>Scroll Speed</Label>
            <span className="text-sm font-medium text-muted-foreground">{scrollSpeed}s</span>
          </div>
          <Slider
            value={[scrollSpeed]}
            onValueChange={(v) => setScrollSpeed(v[0])}
            min={3}
            max={20}
            step={1}
          />
          <p className="text-xs text-muted-foreground">
            Lower value = faster scroll. Recommended: 6-10 seconds
          </p>
        </div>

        <div className="p-4 rounded-lg bg-primary text-primary-foreground text-xs text-center">
          <span className="font-medium">Preview:</span> {text || 'No text set'}
        </div>

        <Button onClick={handleSave} disabled={updateConfig.isPending}>
          {updateConfig.isPending ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Save className="h-4 w-4 mr-2" />
          )}
          Save Settings
        </Button>
      </CardContent>
    </Card>
  );
};

export default AnnouncementBarTab;
