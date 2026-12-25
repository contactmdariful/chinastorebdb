import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { Label } from '@/components/ui/label';
import WhatsAppCodeButton from '@/components/auth/WhatsAppCodeButton';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2, Phone, KeyRound, ShieldCheck, ArrowLeft } from 'lucide-react';
import SEOHead from '@/components/common/SEOHead';

const phoneRegex = /^(?:\+?880|0)?1[3-9]\d{8}$/;

function phoneToEmail(phone: string): string {
  const cleaned = phone.replace(/\D/g, '');
  return `${cleaned}@customer.local`;
}

type View = 'login' | 'password-setup' | 'forgot-password';

const CustomerLogin = () => {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'otp' | 'password'>('otp');
  const [view, setView] = useState<View>('login');

  // OTP flow state
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [waOtp, setWaOtp] = useState(false);
  const [otp, setOtp] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  // Password setup state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [settingPassword, setSettingPassword] = useState(false);

  // Password login state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Forgot password state
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotOtpSent, setForgotOtpSent] = useState(false);
  const [waForgotOtp, setWaForgotOtp] = useState(false);
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotOtpVerified, setForgotOtpVerified] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [sendingForgotOtp, setSendingForgotOtp] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  const handleSendOtp = async () => {
    if (!phoneRegex.test(phone)) {
      toast.error('Please enter a valid Bangladesh mobile number');
      return;
    }
    setSendingOtp(true);
    try {
      const { data, error } = await supabase.functions.invoke('customer-auth', {
        body: { action: 'send-otp', phone },
      });
      if (error) throw error;
      if (data?.success) {
        setOtpSent(true);
        setWaOtp(data.whatsapp_available === true);
        toast.success('OTP sent to your mobile number');
      } else {
        toast.error(data?.error || 'Failed to send OTP');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send OTP');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otp.length !== 6) {
      toast.error('Please enter the 6-digit OTP');
      return;
    }
    setVerifyingOtp(true);
    try {
      const { data, error } = await supabase.functions.invoke('customer-auth', {
        body: { action: 'verify-otp', phone, otp },
      });
      if (error) throw error;
      if (!data?.success) {
        toast.error(data?.error || 'OTP verification failed');
        return;
      }

      if (data.session) {
        await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
      }

      if (data.needs_password_setup) {
        setView('password-setup');
        toast.success('OTP verified! Please set a password for future logins.');
      } else {
        toast.success('Login successful!');
        navigate('/account');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Verification failed');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleSetPassword = async () => {
    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    setSettingPassword(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data, error } = await supabase.functions.invoke('customer-auth', {
        body: { action: 'set-password', password: newPassword },
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (error) throw error;
      if (data?.success) {
        toast.success('Password set successfully!');
        navigate('/account');
      } else {
        toast.error(data?.error || 'Failed to set password');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to set password');
    } finally {
      setSettingPassword(false);
    }
  };

  const handlePasswordLogin = async () => {
    if (!phoneRegex.test(loginPhone)) {
      toast.error('Please enter a valid Bangladesh mobile number');
      return;
    }
    if (!loginPassword) {
      toast.error('Please enter your password');
      return;
    }
    setLoggingIn(true);
    try {
      const email = phoneToEmail(loginPhone);
      const { error } = await supabase.auth.signInWithPassword({ email, password: loginPassword });
      if (error) {
        if (error.message.includes('Invalid login')) {
          toast.error('Invalid phone number or password');
        } else {
          toast.error(error.message);
        }
        return;
      }
      toast.success('Login successful!');
      navigate('/account');
    } catch (err: any) {
      toast.error(err?.message || 'Login failed');
    } finally {
      setLoggingIn(false);
    }
  };

  // ─── Forgot password handlers ───
  const handleSendForgotOtp = async () => {
    if (!phoneRegex.test(forgotPhone)) {
      toast.error('Please enter a valid Bangladesh mobile number');
      return;
    }
    setSendingForgotOtp(true);
    try {
      const { data, error } = await supabase.functions.invoke('customer-auth', {
        body: { action: 'send-otp', phone: forgotPhone },
      });
      if (error) throw error;
      if (data?.success) {
        setForgotOtpSent(true);
        setWaForgotOtp(data.whatsapp_available === true);
        toast.success('OTP sent to your mobile number');
      } else {
        toast.error(data?.error || 'Failed to send OTP');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send OTP');
    } finally {
      setSendingForgotOtp(false);
    }
  };

  const handleResetPassword = async () => {
    if (forgotOtp.length !== 6) {
      toast.error('Please enter the 6-digit OTP');
      return;
    }
    if (resetPassword.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (resetPassword !== resetConfirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    setResettingPassword(true);
    try {
      const { data, error } = await supabase.functions.invoke('customer-auth', {
        body: { action: 'reset-password', phone: forgotPhone, otp: forgotOtp, new_password: resetPassword },
      });
      if (error) throw error;
      if (data?.success) {
        toast.success('Password reset successfully! You can now login.');
        setView('login');
        setTab('password');
        setLoginPhone(forgotPhone);
        // Reset forgot password state
        setForgotPhone('');
        setForgotOtpSent(false);
        setForgotOtp('');
        setForgotOtpVerified(false);
        setResetPassword('');
        setResetConfirmPassword('');
      } else {
        toast.error(data?.error || 'Failed to reset password');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reset password');
    } finally {
      setResettingPassword(false);
    }
  };

  const handleBackToLogin = () => {
    setView('login');
    setForgotPhone('');
    setForgotOtpSent(false);
    setForgotOtp('');
    setForgotOtpVerified(false);
    setResetPassword('');
    setResetConfirmPassword('');
  };

  // ─── Password setup view ───
  if (view === 'password-setup') {
    return (
      <Layout>
      <SEOHead title="Customer Login - ChinaStoreBD" canonicalPath="/customer/login" noindex />
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="max-w-md mx-auto">
            <Card>
              <CardHeader className="text-center">
                <ShieldCheck className="h-10 w-10 mx-auto text-primary mb-2" />
                <CardTitle>Set Your Password</CardTitle>
                <p className="text-sm text-muted-foreground mt-1">
                  Create a password to login easily next time
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>New Password</Label>
                  <Input
                    type="password"
                    placeholder="At least 6 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Confirm Password</Label>
                  <Input
                    type="password"
                    placeholder="Confirm your password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
                <Button onClick={handleSetPassword} disabled={settingPassword} className="w-full">
                  {settingPassword ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Set Password
                </Button>
                <Button variant="ghost" className="w-full" onClick={() => navigate('/account')}>
                  Skip for now
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </Layout>
    );
  }

  // ─── Forgot password view ───
  if (view === 'forgot-password') {
    return (
      <Layout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="max-w-md mx-auto">
            <h1 className="text-2xl font-bold text-center mb-6">Reset Password</h1>
            <Card>
              <CardHeader className="text-center">
                <KeyRound className="h-8 w-8 mx-auto text-primary mb-2" />
                <CardTitle className="text-lg">Forgot Password</CardTitle>
                <p className="text-sm text-muted-foreground">
                  {!forgotOtpSent
                    ? 'Enter your mobile number to receive a verification code'
                    : 'Enter the OTP and your new password'}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                {!forgotOtpSent ? (
                  <>
                    <div className="space-y-2">
                      <Label>Mobile Number</Label>
                      <Input
                        type="tel"
                        placeholder="01XXXXXXXXX"
                        value={forgotPhone}
                        onChange={(e) => setForgotPhone(e.target.value)}
                      />
                    </div>
                    <Button onClick={handleSendForgotOtp} disabled={sendingForgotOtp} className="w-full">
                      {sendingForgotOtp ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                      Send OTP
                    </Button>
                  </>
                ) : (
                  <>
                    <div className="space-y-2">
                      <Label>Verification Code</Label>
                      <div className="flex justify-center">
                        <InputOTP maxLength={6} value={forgotOtp} onChange={setForgotOtp}>
                          <InputOTPGroup>
                            <InputOTPSlot index={0} />
                            <InputOTPSlot index={1} />
                            <InputOTPSlot index={2} />
                            <InputOTPSlot index={3} />
                            <InputOTPSlot index={4} />
                            <InputOTPSlot index={5} />
                          </InputOTPGroup>
                        </InputOTP>
                      </div>
                    </div>
                    {waForgotOtp && <WhatsAppCodeButton phone={forgotPhone} />}
                    <div className="space-y-2">
                      <Label>New Password</Label>
                      <Input
                        type="password"
                        placeholder="At least 6 characters"
                        value={resetPassword}
                        onChange={(e) => setResetPassword(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Confirm New Password</Label>
                      <Input
                        type="password"
                        placeholder="Confirm your password"
                        value={resetConfirmPassword}
                        onChange={(e) => setResetConfirmPassword(e.target.value)}
                      />
                    </div>
                    <Button onClick={handleResetPassword} disabled={resettingPassword} className="w-full">
                      {resettingPassword ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                      Reset Password
                    </Button>
                    <Button
                      variant="ghost"
                      className="w-full"
                      onClick={() => {
                        setForgotOtpSent(false);
                        setForgotOtp('');
                      }}
                    >
                      Change Number
                    </Button>
                  </>
                )}
                <Button variant="outline" className="w-full" onClick={handleBackToLogin}>
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  Back to Login
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </Layout>
    );
  }

  // ─── Main login view ───
  return (
    <Layout>
      <div className="page-header-minimal">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="font-bold text-foreground">Customer Login</h1>
        </div>
      </div>
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="max-w-md mx-auto">

          <Tabs value={tab} onValueChange={(v) => setTab(v as 'otp' | 'password')}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="otp">OTP Login</TabsTrigger>
              <TabsTrigger value="password">Password Login</TabsTrigger>
            </TabsList>

            {/* OTP Tab */}
            <TabsContent value="otp">
              <Card>
                <CardHeader className="text-center">
                  <Phone className="h-8 w-8 mx-auto text-primary mb-2" />
                  <CardTitle className="text-lg">Login with OTP</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {otpSent
                      ? 'Enter the 6-digit code sent to your phone'
                      : 'Enter your mobile number to receive a verification code'}
                  </p>
                </CardHeader>
                <CardContent className="space-y-4">
                  {!otpSent ? (
                    <>
                      <div className="space-y-2">
                        <Label>Mobile Number</Label>
                        <Input
                          type="tel"
                          placeholder="01XXXXXXXXX"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                        />
                      </div>
                      <Button onClick={handleSendOtp} disabled={sendingOtp} className="w-full">
                        {sendingOtp ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                        Send OTP
                      </Button>
                    </>
                  ) : (
                    <>
                      <div className="flex justify-center">
                        <InputOTP maxLength={6} value={otp} onChange={setOtp}>
                          <InputOTPGroup>
                            <InputOTPSlot index={0} />
                            <InputOTPSlot index={1} />
                            <InputOTPSlot index={2} />
                            <InputOTPSlot index={3} />
                            <InputOTPSlot index={4} />
                            <InputOTPSlot index={5} />
                          </InputOTPGroup>
                        </InputOTP>
                      </div>
                      {waOtp && <WhatsAppCodeButton phone={phone} />}
                      <Button onClick={handleVerifyOtp} disabled={verifyingOtp} className="w-full">
                        {verifyingOtp ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                        Verify OTP
                      </Button>
                      <Button
                        variant="ghost"
                        className="w-full"
                        onClick={() => {
                          setOtpSent(false);
                          setOtp('');
                        }}
                      >
                        Change Number
                      </Button>
                    </>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Password Tab */}
            <TabsContent value="password">
              <Card>
                <CardHeader className="text-center">
                  <KeyRound className="h-8 w-8 mx-auto text-primary mb-2" />
                  <CardTitle className="text-lg">Login with Password</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Use your mobile number and password
                  </p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>Mobile Number</Label>
                    <Input
                      type="tel"
                      placeholder="01XXXXXXXXX"
                      value={loginPhone}
                      onChange={(e) => setLoginPhone(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Password</Label>
                    <Input
                      type="password"
                      placeholder="Your password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                    />
                  </div>
                  <Button onClick={handlePasswordLogin} disabled={loggingIn} className="w-full">
                    {loggingIn ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                    Login
                  </Button>
                  <button
                    type="button"
                    className="w-full text-sm text-primary hover:underline text-center"
                    onClick={() => setView('forgot-password')}
                  >
                    Forgot Password?
                  </button>
                  <p className="text-xs text-center text-muted-foreground">
                    First time? Use the OTP tab to login and set up your password.
                  </p>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </Layout>
  );
};

export default CustomerLogin;
