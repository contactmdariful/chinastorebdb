import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { useSiteInfo } from '@/hooks/useSettings';
import { Loader2, Zap, ArrowLeft, Mail } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { getPublicOrigin } from '@/lib/utils';

const AdminLogin = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const { signIn, user, isAdmin, isStaff, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { data: siteInfo } = useSiteInfo();

  const siteName = siteInfo?.name_en || 'ChinaStoreBD';
  const logoUrl = (siteInfo as { square_logo_url?: string; logo_url?: string })?.square_logo_url || (siteInfo as { logo_url?: string })?.logo_url;

  const from = (location.state as { from?: { pathname: string } })?.from?.pathname || '/admin';

  useEffect(() => {
    if (authLoading) return;
    if (user && (isAdmin || isStaff)) {
      navigate(from, { replace: true });
    }
  }, [authLoading, user, isAdmin, isStaff, navigate, from]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const { error, needsCode: wantsCode } = await signIn(email, password, needsCode ? code.trim() : undefined);
    if (wantsCode) {
      setNeedsCode(true);
      setIsLoading(false);
      return;
    }
    if (error) {
      if (needsCode) setCode('');
      toast({ title: 'Login Failed', description: error.message, variant: 'destructive' });
      setIsLoading(false);
      return;
    }
    toast({ title: 'Welcome back!', description: 'You have successfully logged in.' });
    navigate(from, { replace: true });
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      toast({ title: 'Email required', description: 'Please enter your email address.', variant: 'destructive' });
      return;
    }
    setIsLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${getPublicOrigin()}/admin/reset-password`,
    });
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } else {
      setResetSent(true);
      toast({ title: 'Reset link sent', description: 'Check your email for the password reset link.' });
    }
    setIsLoading(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-primary/5 to-accent/10 p-4 relative overflow-hidden">
      {/* Background decorations */}
      <div className="absolute inset-0 opacity-[0.02] bg-[linear-gradient(hsl(var(--primary))_1px,transparent_1px),linear-gradient(90deg,hsl(var(--primary))_1px,transparent_1px)] bg-[size:60px_60px]" />
      <div className="absolute top-20 right-20 w-40 h-40 rounded-full bg-primary/10 blur-3xl" />
      <div className="absolute bottom-20 left-20 w-32 h-32 rounded-full bg-accent/10 blur-3xl" />
      
      <Card className="w-full max-w-md relative z-10 border-primary/10 shadow-xl">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            {logoUrl ? (
              <img src={logoUrl} alt={siteName} className="h-16 w-auto object-contain" />
            ) : (
              <div className="flex items-center gap-2">
                <Zap className="h-8 w-8 text-primary" />
                <span className="text-2xl font-bold">{siteName}</span>
              </div>
            )}
          </div>
          <CardTitle>{isForgotPassword ? 'Reset Password' : 'Admin Login'}</CardTitle>
          <CardDescription>
            {isForgotPassword 
              ? 'Enter your email to receive a password reset link'
              : 'Enter your credentials to access the admin panel'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isForgotPassword ? (
            resetSent ? (
              <div className="text-center space-y-4">
                <div className="w-16 h-16 mx-auto rounded-full bg-primary/10 flex items-center justify-center">
                  <Mail className="h-8 w-8 text-primary" />
                </div>
                <p className="text-sm text-muted-foreground">
                  A password reset link has been sent to <strong>{email}</strong>.
                </p>
                <Button variant="outline" className="w-full" onClick={() => { setIsForgotPassword(false); setResetSent(false); }}>
                  <ArrowLeft className="mr-2 h-4 w-4" /> Back to Login
                </Button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="reset-email">Email</Label>
                  <Input id="reset-email" type="email" placeholder="admin@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
                <Button type="submit" className="w-full" disabled={isLoading}>
                  {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending...</> : 'Send Reset Link'}
                </Button>
                <Button type="button" variant="ghost" className="w-full" onClick={() => setIsForgotPassword(false)}>
                  <ArrowLeft className="mr-2 h-4 w-4" /> Back to Login
                </Button>
              </form>
            )
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" placeholder="admin@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              {needsCode && (
                <div className="space-y-2">
                  <Label htmlFor="code">Two-step code</Label>
                  <Input id="code" inputMode="text" autoComplete="one-time-code" autoFocus placeholder="6-digit code or recovery code" value={code} onChange={(e) => setCode(e.target.value)} required />
                  <p className="text-xs text-muted-foreground">Open your authenticator app and enter the code for this site. Lost your phone? Use one of your recovery codes, or ask an admin to reset it.</p>
                </div>
              )}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <button type="button" onClick={() => setIsForgotPassword(true)} className="text-xs text-primary hover:underline">Forgot Password?</button>
                </div>
                <Input id="password" type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required readOnly={needsCode} />
              </div>
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing in...</> : 'Sign In'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminLogin;
