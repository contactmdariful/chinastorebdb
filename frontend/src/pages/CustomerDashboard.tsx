import SEOHead from '@/components/common/SEOHead';
import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import {
  Search, Package, Truck, CheckCircle, Clock,
  Loader2, ShoppingBag, AlertCircle, LogOut, User, Shield,
} from 'lucide-react';
import OrdersTab from '@/components/customer/OrdersTab';
import ProfileTab from '@/components/customer/ProfileTab';
import SecurityTab from '@/components/customer/SecurityTab';

const phoneRegex = /^(?:\+?880|0)?1[3-9]\d{8}$/;

/** A guest's order-lookup phone, remembered on this device for 30 days (forgotten at logout). */
const SAVED_PHONE_KEY = 'customer_phone';
const SAVED_PHONE_DAYS = 30;
function readSavedPhone(): string | null {
  try {
    const raw = localStorage.getItem(SAVED_PHONE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { phone?: unknown; at?: unknown };
    if (typeof v?.phone === 'string' && typeof v.at === 'number' && Date.now() - v.at < SAVED_PHONE_DAYS * 86400_000) return v.phone;
  } catch { /* an old plain value or broken JSON: forget it */ }
  forgetPhone();
  return null;
}
function savePhone(phone: string) {
  try { localStorage.setItem(SAVED_PHONE_KEY, JSON.stringify({ phone, at: Date.now() })); } catch { /* storage blocked */ }
}
function forgetPhone() {
  try { localStorage.removeItem(SAVED_PHONE_KEY); } catch { /* storage blocked */ }
}

const CustomerDashboard = () => {
  const { t } = useLanguage();
  const { user, session, isCustomer, customerPhone, signOut, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [searchPhone, setSearchPhone] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (user && isCustomer) navigate('/account', { replace: true });
  }, [user, isCustomer, navigate]);

  useEffect(() => {
    if (user && isCustomer && customerPhone) {
      setSearchPhone(customerPhone);
      setPhone(customerPhone);
    } else if (!user) {
      const saved = readSavedPhone();
      if (saved) {
        setPhone(saved);
        setSearchPhone(saved);
      }
    }
  }, [user, isCustomer, customerPhone]);

  const { data: orders, isLoading } = useQuery({
    queryKey: ['customer-dashboard', searchPhone],
    queryFn: async () => {
      if (!searchPhone) return [];
      const { data, error: fnError } = await supabase.functions.invoke('track-order', {
        body: { phone: searchPhone },
      });
      if (fnError) throw fnError;
      return data?.orders || [];
    },
    enabled: !!searchPhone,
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!phone.trim()) { setError('Please enter mobile number'); return; }
    if (!phoneRegex.test(phone)) { setError('Please enter a valid Bangladesh mobile number'); return; }
    savePhone(phone);
    setSearchPhone(phone);
  };

  const handleLogout = async () => {
    forgetPhone();
    if (user) {
      await signOut();
      setSearchPhone('');
      setPhone('');
      navigate('/');
    } else {
      setPhone('');
      setSearchPhone('');
    }
  };

  // Stats
  const totalOrders = orders?.length || 0;
  const delivered = orders?.filter((o: any) => o.status === 'delivered').length || 0;
  const pending = orders?.filter((o: any) => ['pending', 'confirmed'].includes(o.status)).length || 0;
  const shipped = orders?.filter((o: any) => o.status === 'shipped').length || 0;

  if (authLoading) {
    return (
      <Layout>
      <SEOHead title="My Account - ChinaStoreBD" canonicalPath="/my-orders" noindex />
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </Layout>
    );
  }

  const showLoginPrompt = !user && !searchPhone;

  return (
    <Layout>
      <div className="page-header-minimal">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center max-w-3xl">
          <h1 className="font-bold text-foreground">My Account</h1>
          <p className="text-muted-foreground mt-1">Manage your orders, profile and account settings</p>
        </div>
      </div>
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="max-w-3xl mx-auto">

          {showLoginPrompt && (
            <div className="max-w-md mx-auto space-y-4">
              <Card>
                <CardContent className="pt-6">
                  <form onSubmit={handleSearch} className="space-y-4">
                    <p className="text-sm text-muted-foreground text-center">
                      Enter your mobile number to view orders
                    </p>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        type="tel"
                        placeholder="01XXXXXXXXX"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="pl-10"
                      />
                    </div>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    <Button type="submit" className="w-full">View My Orders</Button>
                  </form>
                </CardContent>
              </Card>
              <div className="text-center">
                <p className="text-sm text-muted-foreground mb-2">Have an account?</p>
                <Button variant="outline" asChild>
                  <Link to="/customer/login">Login to Your Account</Link>
                </Button>
              </div>
            </div>
          )}

          {(user || searchPhone) && (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  {user ? (
                    <>Logged in as <span className="font-medium text-foreground">{customerPhone || user.user_metadata?.phone || user.email}</span></>
                  ) : (
                    <>Showing orders for <span className="font-medium text-foreground">{searchPhone}</span></>
                  )}
                </p>
                <Button variant="ghost" size="sm" onClick={handleLogout}>
                  {user ? <><LogOut className="h-4 w-4 mr-1" /> Logout</> : 'Change Number'}
                </Button>
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <>
                  {/* Stats — white cards with orange accent */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="bg-card rounded-xl p-4 text-center border border-border card-hover-lift">
                      <ShoppingBag className="h-5 w-5 mx-auto mb-1 text-primary" />
                      <p className="text-2xl font-extrabold text-primary">{totalOrders}</p>
                      <p className="text-xs text-muted-foreground">Total Orders</p>
                    </div>
                    <div className="bg-card rounded-xl p-4 text-center border border-border card-hover-lift">
                      <CheckCircle className="h-5 w-5 mx-auto mb-1 text-green-500" />
                      <p className="text-2xl font-extrabold text-foreground">{delivered}</p>
                      <p className="text-xs text-muted-foreground">Delivered</p>
                    </div>
                    <div className="bg-card rounded-xl p-4 text-center border border-border card-hover-lift">
                      <Truck className="h-5 w-5 mx-auto mb-1 text-primary" />
                      <p className="text-2xl font-extrabold text-foreground">{shipped}</p>
                      <p className="text-xs text-muted-foreground">In Transit</p>
                    </div>
                    <div className="bg-card rounded-xl p-4 text-center border border-border card-hover-lift">
                      <AlertCircle className="h-5 w-5 mx-auto mb-1 text-accent" />
                      <p className="text-2xl font-extrabold text-foreground">{pending}</p>
                      <p className="text-xs text-muted-foreground">Pending</p>
                    </div>
                  </div>

                  {/* Tabbed Content */}
                  {user ? (
                    <Tabs defaultValue="orders" className="w-full">
                      <TabsList className="w-full grid grid-cols-3">
                        <TabsTrigger value="orders" className="flex items-center gap-1.5">
                          <Package className="h-4 w-4" />
                          <span className="hidden sm:inline">Orders</span>
                        </TabsTrigger>
                        <TabsTrigger value="profile" className="flex items-center gap-1.5">
                          <User className="h-4 w-4" />
                          <span className="hidden sm:inline">Profile</span>
                        </TabsTrigger>
                        <TabsTrigger value="security" className="flex items-center gap-1.5">
                          <Shield className="h-4 w-4" />
                          <span className="hidden sm:inline">Security</span>
                        </TabsTrigger>
                      </TabsList>
                      <TabsContent value="orders">
                        <OrdersTab orders={orders || []} />
                      </TabsContent>
                      <TabsContent value="profile">
                        <ProfileTab session={session} />
                      </TabsContent>
                      <TabsContent value="security">
                        <SecurityTab customerPhone={customerPhone} onLogout={handleLogout} />
                      </TabsContent>
                    </Tabs>
                  ) : (
                    <OrdersTab orders={orders || []} />
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
};

export default CustomerDashboard;
