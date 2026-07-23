'use client';
import { Suspense } from 'react';

import { useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { TechOrbitDisplay, Ripple, Input, Label, BottomGradient } from '@/features/auth/components/modern-animated-sign-in';
import { ButtonGlow } from '@/components/ui/ButtonGlow';
import Link from 'next/link';
import { Eye, EyeOff, Wand2 } from 'lucide-react';
import { useEffect } from 'react';

function RegisterPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  
  const isVerified = searchParams.get('verified') === 'true';
  const [userEmail, setUserEmail] = useState('');

  useEffect(() => {
    if (isVerified) {
      supabase.auth.getUser().then(({ data }) => {
        if (data.user?.email) setUserEmail(data.user.email);
      });
    }
  }, [isVerified, supabase]);

  const generateStrongPassword = () => {
    const length = 16;
    const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
    let password = "";
    password += "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)];
    password += "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(Math.random() * 26)];
    password += "0123456789"[Math.floor(Math.random() * 10)];
    password += "!@#$%^&*"[Math.floor(Math.random() * 8)];
    
    for (let i = password.length; i < length; ++i) {
      password += charset[Math.floor(Math.random() * charset.length)];
    }
    const result = password.split('').sort(() => 0.5 - Math.random()).join('');
    
    const passInput = document.getElementById('password') as HTMLInputElement;
    const confirmInput = document.getElementById('confirm_password') as HTMLInputElement;
    if (passInput) passInput.value = result;
    if (confirmInput) confirmInput.value = result;
    setShowPassword(true);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setServerError(null);

    if (!agreed) {
      setServerError('You must agree to the Terms of Service and Privacy Policy.');
      return;
    }

    const formData = new FormData(event.currentTarget);
    const email = formData.get('email') as string || userEmail;
    const fullName = formData.get('full_name') as string;
    const organizationName = formData.get('organization_name') as string;

    if (isVerified) {
      setLoading(true);
      const { createOrgAndProfile } = await import('./actions');
      const result = await createOrgAndProfile(fullName, organizationName);
      setLoading(false);
      
      if (result.error) {
        setServerError(result.error);
        return;
      }
      
      router.push('/pending-approval');
      return;
    }

    const password = formData.get('password') as string;
    const confirmPassword = formData.get('confirm_password') as string;

    if (password !== confirmPassword) {
      setServerError('Passwords do not match.');
      return;
    }

    if (password.length < 6) {
      setServerError('Password must be at least 6 characters long.');
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          organization_name: organizationName,
        },
        emailRedirectTo: `${window.location.origin}/callback`,
      },
    });

    setLoading(false);

    if (error) {
      setServerError(error.message);
      return;
    }

    router.push('/verify-email');
  };

  const handleGoogleVerify = async () => {
    setServerError(null);
    setLoading(true);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/callback?next=${encodeURIComponent('/register?verified=true')}`,
      },
    });

    if (error) {
      setServerError(error.message);
      setLoading(false);
    }
  };

  return (
    <div className="flex w-full h-screen bg-black text-white relative overflow-hidden selection:bg-orange-500/30">
      <div className="z-10 flex w-full h-screen items-stretch justify-center overflow-hidden">
        {/* Left Side: Tech Orbit Display */}
        <div className="hidden lg:flex w-1/2 h-screen relative justify-center items-center overflow-hidden bg-zinc-950">
          <Ripple />
          <TechOrbitDisplay iconsArray={[]} text="KantaSwara" />
        </div>

        {/* Right Side: Auth Form */}
        <div className="w-full lg:w-1/2 h-screen flex justify-center p-6 md:p-12 overflow-y-auto">
          <div className="w-full max-w-md relative z-20 py-8 my-auto">
            
            <div className="mb-8">
              <h2 className="font-bold text-3xl text-zinc-100">
                Register Organization
              </h2>
              <p className="text-zinc-400 text-sm max-w-sm mt-2">
                Create a B2B workspace for your team on KantaSwara.
              </p>
              {isVerified && (
                <div className="mt-4 inline-flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs px-3 py-1.5 rounded-full">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  Email verified with Google
                </div>
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="full_name" className="text-zinc-300">Full Name <span className="text-red-500">*</span></Label>
                <Input id="full_name" name="full_name" type="text" placeholder="Jane Doe" required />
              </div>

              <div className="space-y-2">
                <Label htmlFor="organization_name" className="text-zinc-300">Organization Name <span className="text-red-500">*</span></Label>
                <Input id="organization_name" name="organization_name" type="text" placeholder="Acme Voice Corp" required />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="email" className="text-zinc-300">Work Email <span className="text-red-500">*</span></Label>
                </div>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <Input id="email" name="email" type="email" placeholder="name@company.com" required={!isVerified} disabled={isVerified} defaultValue={isVerified ? userEmail : undefined} />
                  </div>
                  {!isVerified && (
                    <button
                      type="button"
                      onClick={handleGoogleVerify}
                      title="Verify via Google"
                      className="flex-shrink-0 px-3 h-[44px] flex items-center justify-center bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 rounded-md transition-colors shadow-sm shadow-black/50"
                    >
                      <svg viewBox="0 0 24 24" className="w-5 h-5" xmlns="http://www.w3.org/2000/svg">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                      </svg>
                    </button>
                  )}
                </div>
              </div>

              {!isVerified && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="password" className="text-zinc-300">Password <span className="text-red-500">*</span></Label>
                    <div className="relative">
                      <Input id="password" name="password" type={showPassword ? "text" : "password"} placeholder="••••••••" required />
                      <div className="absolute inset-y-0 right-0 pr-3 flex items-center gap-2 text-sm leading-5">
                        <button
                          type="button"
                          title="Generate strong password"
                          onClick={generateStrongPassword}
                          className="text-zinc-500 hover:text-zinc-300 transition-colors"
                        >
                          <Wand2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="text-zinc-500 hover:text-zinc-300 transition-colors"
                        >
                          {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirm_password" className="text-zinc-300">Confirm Password <span className="text-red-500">*</span></Label>
                    <div className="relative">
                      <Input id="confirm_password" name="confirm_password" type={showPassword ? "text" : "password"} placeholder="••••••••" required />
                    </div>
                  </div>
                </div>
              )}

              {/* Trust Message */}
              <div className="bg-zinc-900/50 border border-zinc-800 rounded-lg p-3 mt-2 flex gap-3 items-start">
                <div className="mt-0.5">
                  <svg className="w-4 h-4 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                  </svg>
                </div>
                <p className="text-xs text-zinc-400 leading-tight">
                  Your organization will have its own secure workspace with enterprise-grade authentication and tenant isolation. Your data is isolated and securely protected.
                </p>
              </div>

              {/* Legal Agreement */}
              <div className="flex items-start gap-2 mt-4 pt-2">
                <input 
                  type="checkbox" 
                  id="terms" 
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-orange-500 focus:ring-orange-500 focus:ring-offset-black cursor-pointer"
                />
                <Label htmlFor="terms" className="text-sm text-zinc-400 font-normal leading-relaxed cursor-pointer">
                  I agree to the <Link href="/terms" className="text-[#ff6600] hover:underline">Terms of Service</Link> and <Link href="/privacy" className="text-[#ff6600] hover:underline">Privacy Policy</Link>.
                </Label>
              </div>

              {serverError && (
                <div className="bg-red-500/10 border border-red-500/20 text-red-500 text-sm p-3 rounded-md">
                  {serverError}
                </div>
              )}

              <ButtonGlow
                type="submit"
                disabled={!agreed || loading}
                className="mt-4 w-full"
                showArrow={false}
              >
                {loading ? 'Creating...' : 'Create Organization'}
              </ButtonGlow>
            </form>

            <div className="mt-6 text-center">
              <Link href="/login" className="text-sm text-[#ff6600] hover:underline">
                Already have an account? Sign In
              </Link>
            </div>

            {/* What Happens Next Summary */}
            <div className="mt-10 pt-6 border-t border-zinc-800">
              <h3 className="text-sm font-semibold text-zinc-300 mb-4 uppercase tracking-wider">After Registration:</h3>
              <ul className="space-y-3">
                <li className="flex items-center gap-3 text-sm text-zinc-400">
                  <div className="w-5 h-5 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-xs text-orange-400">1</div>
                  Verify your email
                </li>
                <li className="flex items-center gap-3 text-sm text-zinc-400">
                  <div className="w-5 h-5 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-xs text-orange-400">2</div>
                  Organization approval
                </li>
                <li className="flex items-center gap-3 text-sm text-zinc-400">
                  <div className="w-5 h-5 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-xs text-orange-400">3</div>
                  Workspace activation
                </li>
                <li className="flex items-center gap-3 text-sm text-zinc-400">
                  <div className="w-5 h-5 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-xs text-orange-400">4</div>
                  Organization setup
                </li>
                <li className="flex items-center gap-3 text-sm text-zinc-400">
                  <div className="w-5 h-5 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-xs text-orange-400">5</div>
                  Submit your first AI Agent requirement
                </li>
              </ul>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <RegisterPageContent />
    </Suspense>
  );
}
