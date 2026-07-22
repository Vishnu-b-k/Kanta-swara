'use client';

import { useState } from 'react';
import { completeSetup } from './actions';
import { Building2, Globe, Clock, MapPin } from 'lucide-react';
import { TechOrbitDisplay, Ripple, Input, Label, BottomGradient } from '@/features/auth/components/modern-animated-sign-in';

export default function OrganizationSetupPage() {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    
    const formData = new FormData(event.currentTarget);
    const result = await completeSetup(formData);
    
    // completeSetup redirects on success, so we only handle errors
    if (result && !result.success) {
      setError(result.error || 'Failed to complete setup');
      setLoading(false);
    }
  };

  return (
    <div className="flex w-full min-h-screen bg-black text-white relative overflow-hidden selection:bg-orange-500/30">
      <div className="z-10 flex w-full min-h-screen items-stretch justify-center">
        
        {/* Left Side */}
        <div className="hidden lg:flex w-1/2 relative justify-center items-center bg-zinc-950/50 border-r border-zinc-900">
          <Ripple />
          <div className="text-center relative z-10 max-w-sm">
            <div className="w-16 h-16 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <Building2 className="w-8 h-8 text-emerald-500" />
            </div>
            <h2 className="text-2xl font-bold mb-4">Workspace Approved</h2>
            <p className="text-zinc-400 text-sm leading-relaxed">
              Your organization has been approved by the KantaSwara platform team. Complete this final step to configure your workspace and gain access to the dashboard.
            </p>
          </div>
        </div>

        {/* Right Side */}
        <div className="w-full lg:w-1/2 flex justify-center items-center p-6 md:p-12 overflow-y-auto">
          <div className="w-full max-w-md relative z-20 py-12">
            
            <div className="mb-8">
              <h1 className="font-bold text-3xl text-neutral-800 dark:text-neutral-200">
                Setup Organization
              </h1>
              <p className="text-neutral-600 text-sm dark:text-neutral-300 mt-2">
                Provide basic business information to initialize your workspace.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              
              <div className="space-y-2">
                <Label htmlFor="business_domain">Business Domain / Industry <span className="text-red-500">*</span></Label>
                <div className="relative">
                  <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <Input id="business_domain" name="business_domain" type="text" placeholder="e.g. Healthcare, E-Commerce, Real Estate" required className="pl-10" />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="country">Country <span className="text-red-500">*</span></Label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <Input id="country" name="country" type="text" placeholder="e.g. United States" required className="pl-10" />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="timezone">Timezone <span className="text-red-500">*</span></Label>
                <div className="relative">
                  <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <select 
                    id="timezone" 
                    name="timezone" 
                    required 
                    defaultValue=""
                    className="flex h-10 w-full border-none bg-zinc-50 dark:bg-zinc-800 text-black dark:text-white shadow-input rounded-md px-10 py-2 text-sm placeholder:text-neutral-400 dark:placeholder-text-neutral-600 focus-visible:outline-none focus-visible:ring-[2px] focus-visible:ring-neutral-400 dark:focus-visible:ring-neutral-600 disabled:cursor-not-allowed disabled:opacity-50 transition duration-400 appearance-none"
                  >
                    <option value="" disabled>Select a timezone...</option>
                    <option value="America/New_York">Eastern Time (ET)</option>
                    <option value="America/Chicago">Central Time (CT)</option>
                    <option value="America/Denver">Mountain Time (MT)</option>
                    <option value="America/Los_Angeles">Pacific Time (PT)</option>
                    <option value="Europe/London">London (GMT/BST)</option>
                    <option value="Asia/Kolkata">India (IST)</option>
                    <option value="Asia/Singapore">Singapore (SGT)</option>
                    <option value="Australia/Sydney">Sydney (AEST/AEDT)</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="business_hours">Business Hours <span className="text-red-500">*</span></Label>
                <Input id="business_hours" name="business_hours" type="text" placeholder="e.g. 9 AM - 5 PM, Mon-Fri" required />
              </div>

              {error && (
                <div className="bg-red-500/10 border border-red-500/20 text-red-500 text-sm p-3 rounded-md">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="bg-gradient-to-br relative group/btn from-emerald-500 to-emerald-600 block w-full text-white rounded-full h-10 font-medium shadow-[0px_1px_0px_0px_#ffffff40_inset] outline-none hover:cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed mt-8"
              >
                <span>{loading ? 'Initializing...' : 'Complete Setup & Go to Dashboard'} &rarr;</span>
                <BottomGradient />
              </button>
            </form>
          </div>
        </div>

      </div>
    </div>
  );
}
