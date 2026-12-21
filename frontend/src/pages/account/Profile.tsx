import { useNavigate } from 'react-router-dom';
import ProfileTab from '@/components/customer/ProfileTab';
import SecurityTab from '@/components/customer/SecurityTab';
import { PageTitle } from '@/components/account/shared';
import { useAuth } from '@/contexts/AuthContext';

export default function Profile() {
  const { session, customerPhone, signOut } = useAuth();
  const nav = useNavigate();
  return (
    <div className="space-y-6">
      <PageTitle title="My Profile" hint="Your details and password" />
      <ProfileTab session={session} />
      <SecurityTab customerPhone={customerPhone} onLogout={async () => { await signOut(); nav('/'); }} />
    </div>
  );
}
