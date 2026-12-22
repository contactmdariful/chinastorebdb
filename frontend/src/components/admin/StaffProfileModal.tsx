import { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Camera, Loader2, Save, KeyRound, Mail } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { prepareImageUpload } from '@/lib/prepareImageUpload';
import { toast } from 'sonner';

interface StaffMember {
  user_id: string;
  email: string;
  display_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  is_active: boolean;
  roles: string[];
  address: string | null;
  designation: string | null;
  emergency_contact: string | null;
  notes: string | null;
}

interface StaffProfileModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: StaffMember;
  onUpdateProfile: (data: any) => void;
  onResetPassword: (data: { user_id: string; new_password: string }) => void;
  onUpdateEmail: (data: { user_id: string; new_email: string }) => void;
  onToggleActive: (userId: string, currentActive: boolean) => void;
  isUpdating: boolean;
}

const ROLE_COLORS: Record<string, string> = {
  super_admin: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
  admin: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
  manager: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
  support: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
  technical: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
};

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  manager: 'Manager',
  support: 'Support',
  technical: 'Technical',
};

const StaffProfileModal = ({
  open,
  onOpenChange,
  member,
  onUpdateProfile,
  onResetPassword,
  onUpdateEmail,
  onToggleActive,
  isUpdating,
}: StaffProfileModalProps) => {
  const [displayName, setDisplayName] = useState(member.display_name || '');
  const [phone, setPhone] = useState(member.phone || '');
  const [address, setAddress] = useState(member.address || '');
  const [designation, setDesignation] = useState(member.designation || '');
  const [emergencyContact, setEmergencyContact] = useState(member.emergency_contact || '');
  const [notes, setNotes] = useState(member.notes || '');

  const [newEmail, setNewEmail] = useState(member.email || '');
  const [newPassword, setNewPassword] = useState('');
  const [showPasswordConfirm, setShowPasswordConfirm] = useState(false);

  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const initials = (member.display_name || 'U').slice(0, 2).toUpperCase();

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    setUploading(true);
    try {
      const uploadImage = await prepareImageUpload(file);
      const filePath = `${member.user_id}/avatar-${Date.now()}.webp`;

      const { error: uploadError } = await supabase.storage
        .from('team-avatars')
        .upload(filePath, uploadImage, { upsert: true, cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: 'image/webp' });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('team-avatars')
        .getPublicUrl(filePath);

      onUpdateProfile({
        user_id: member.user_id,
        avatar_url: `${publicUrl}?t=${Date.now()}`,
      });
    } catch (err: any) {
      toast.error(err.message || 'Failed to upload avatar');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveBasicInfo = () => {
    onUpdateProfile({
      user_id: member.user_id,
      display_name: displayName,
      phone,
      address,
      designation,
      emergency_contact: emergencyContact,
      notes,
    });
  };

  const handleEmailUpdate = () => {
    if (!newEmail || newEmail === member.email) return;
    onUpdateEmail({ user_id: member.user_id, new_email: newEmail });
  };

  const handlePasswordReset = () => {
    if (!newPassword || newPassword.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    setShowPasswordConfirm(true);
  };

  const confirmPasswordReset = () => {
    onResetPassword({ user_id: member.user_id, new_password: newPassword });
    setNewPassword('');
    setShowPasswordConfirm(false);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Staff Profile</DialogTitle>
          </DialogHeader>

          {/* Profile Header */}
          <div className="flex items-center gap-4 pb-4 border-b">
            <div className="relative">
              <Avatar className="h-16 w-16">
                <AvatarImage src={member.avatar_url || undefined} />
                <AvatarFallback className="text-lg">{initials}</AvatarFallback>
              </Avatar>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-md hover:bg-primary/90 transition-colors"
              >
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarUpload}
              />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-lg truncate">{member.display_name || 'Unnamed'}</h3>
              <p className="text-sm text-muted-foreground truncate">{member.email || member.user_id.slice(0, 12) + '...'}</p>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {member.roles.map((role) => (
                  <Badge key={role} variant="secondary" className={`text-xs ${ROLE_COLORS[role] || ''}`}>
                    {ROLE_LABELS[role] || role}
                  </Badge>
                ))}
                <Badge variant={member.is_active ? 'default' : 'destructive'} className="text-xs">
                  {member.is_active ? 'Active' : 'Inactive'}
                </Badge>
              </div>
            </div>
          </div>

          <Tabs defaultValue="basic" className="mt-2">
            <TabsList className="w-full">
              <TabsTrigger value="basic" className="flex-1">Basic Info</TabsTrigger>
              <TabsTrigger value="account" className="flex-1">Account</TabsTrigger>
              <TabsTrigger value="status" className="flex-1">Status</TabsTrigger>
            </TabsList>

            {/* ─── Basic Info ─── */}
            <TabsContent value="basic" className="space-y-4 mt-4">
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <Label htmlFor="displayName">Full Name</Label>
                  <Input id="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="phone">Phone Number</Label>
                  <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="designation">Designation</Label>
                  <Input id="designation" value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="e.g. Sales Manager" />
                </div>
                <div>
                  <Label htmlFor="address">Address</Label>
                  <Textarea id="address" value={address} onChange={(e) => setAddress(e.target.value)} rows={2} />
                </div>
                <div>
                  <Label htmlFor="emergencyContact">Emergency Contact</Label>
                  <Input id="emergencyContact" value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="notes">Notes</Label>
                  <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
                </div>
              </div>
              <Button onClick={handleSaveBasicInfo} disabled={isUpdating} className="w-full gap-2">
                {isUpdating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Changes
              </Button>
            </TabsContent>

            {/* ─── Account ─── */}
            <TabsContent value="account" className="space-y-6 mt-4">
              <div className="space-y-3">
                <Label className="flex items-center gap-2"><Mail className="h-4 w-4" /> Change Email</Label>
                <Input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} type="email" />
                <Button
                  onClick={handleEmailUpdate}
                  disabled={isUpdating || !newEmail || newEmail === member.email}
                  variant="outline"
                  className="w-full"
                >
                  Update Email
                </Button>
              </div>

              <div className="space-y-3">
                <Label className="flex items-center gap-2"><KeyRound className="h-4 w-4" /> Reset Password</Label>
                <Input
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  type="password"
                  placeholder="Enter new password (min 6 chars)"
                />
                <Button
                  onClick={handlePasswordReset}
                  disabled={isUpdating || !newPassword}
                  variant="outline"
                  className="w-full"
                >
                  Reset Password
                </Button>
              </div>
            </TabsContent>

            {/* ─── Status ─── */}
            <TabsContent value="status" className="mt-4">
              <div className="flex items-center justify-between p-4 rounded-lg border">
                <div>
                  <p className="font-medium">Account Status</p>
                  <p className="text-sm text-muted-foreground">
                    {member.is_active ? 'This account is currently active' : 'This account is currently inactive'}
                  </p>
                </div>
                <Switch
                  checked={member.is_active}
                  onCheckedChange={() => onToggleActive(member.user_id, member.is_active)}
                />
              </div>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      <AlertDialog open={showPasswordConfirm} onOpenChange={setShowPasswordConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Password Reset</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to reset the password for {member.display_name || 'this member'}? They will need to use the new password to log in.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmPasswordReset}>Reset Password</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default StaffProfileModal;
