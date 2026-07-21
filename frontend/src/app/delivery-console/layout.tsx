import React from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { 
  LayoutDashboard, 
  Inbox, 
  FolderKanban, 
  TestTube, 
  Rocket, 
  Users, 
  Wrench, 
  LogOut 
} from 'lucide-react';

const NAVIGATION = [
  { name: 'Dashboard Overview', href: '/delivery-console', icon: LayoutDashboard },
  { name: 'Agent Requests', href: '/delivery-console/requests', icon: Inbox },
  { name: 'Projects', href: '/delivery-console/projects', icon: FolderKanban },
  { name: 'QA Center', href: '/delivery-console/qa', icon: TestTube },
  { name: 'Deployments', href: '/delivery-console/deployments', icon: Rocket },
  { name: 'Assignments', href: '/delivery-console/assignments', icon: Users },
  { name: 'Maintenance', href: '/delivery-console/maintenance', icon: Wrench },
];

export default async function DeliveryConsoleLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // Hard enforce RBAC
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, full_name, email')
    .eq('id', user.id)
    .single();

  if (!profile || profile.role !== 'solutions_admin') {
    // If not a solutions admin, kick them out
    if (profile?.role === 'super_admin') redirect('/superadmin/dashboard');
    redirect('/dashboard');
  }

  return (
    <div className="flex h-screen overflow-hidden bg-black text-white selection:bg-indigo-500/30">
      
      {/* Sidebar Navigation */}
      <aside className="w-64 bg-[#0a0a0a] border-r border-zinc-800 flex flex-col hidden md:flex">
        <div className="h-16 flex items-center px-6 border-b border-zinc-800">
          <div className="flex items-center gap-2 text-indigo-400 font-bold tracking-tight">
            <div className="w-6 h-6 rounded bg-indigo-500/20 flex items-center justify-center">
              <Rocket size={14} className="text-indigo-500" />
            </div>
            AI Delivery Console
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-6 px-4 space-y-1.5">
          {NAVIGATION.map((item) => {
            const Icon = item.icon;
            return (
              <Link 
                key={item.name} 
                href={item.href}
                className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-zinc-400 hover:text-white hover:bg-zinc-800/50 rounded-lg transition-colors group"
              >
                <Icon size={18} className="text-zinc-500 group-hover:text-indigo-400 transition-colors" />
                {item.name}
              </Link>
            );
          })}
        </div>

        <div className="p-4 border-t border-zinc-800">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center font-medium text-sm text-zinc-300">
              {profile.full_name?.charAt(0) || 'A'}
            </div>
            <div className="overflow-hidden">
              <p className="text-sm font-medium text-white truncate">{profile.full_name}</p>
              <p className="text-xs text-zinc-500 truncate">{profile.email}</p>
            </div>
          </div>
          <form action="/auth/signout" method="post">
            <button type="submit" className="flex items-center gap-2 w-full px-3 py-2 text-sm font-medium text-zinc-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors">
              <LogOut size={16} />
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto bg-black">
        {children}
      </main>

    </div>
  );
}
