import React from 'react';
import { Search, FolderKanban, Clock, MoreVertical, PlayCircle, Settings, User } from 'lucide-react';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const metadata = {
  title: 'Projects — Delivery Console',
};

async function getAgentProjects() {
  const { data, error } = await supabaseAdmin
    .from('agent_projects')
    .select(`
      id,
      request_id,
      organization_id,
      status,
      completion_pct,
      created_at
    `)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching agent projects:', error);
    return [];
  }
  return data;
}

export default async function AgentProjectsPage() {
  const projects = await getAgentProjects();

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Active Projects</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Manage the build, configuration, and delivery of customer AI agents.
          </p>
        </div>
      </div>

      <div className="bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="relative max-w-md w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" size={16} />
            <input 
              type="text" 
              placeholder="Search by Project ID or Organization..." 
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>
          <div className="text-sm text-zinc-400">
            {projects.length} Projects
          </div>
        </div>

        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-zinc-900/50">
              <th className="px-6 py-4 text-xs font-semibold text-zinc-400 uppercase tracking-wider">Project</th>
              <th className="px-6 py-4 text-xs font-semibold text-zinc-400 uppercase tracking-wider">Organization</th>
              <th className="px-6 py-4 text-xs font-semibold text-zinc-400 uppercase tracking-wider">Stage</th>
              <th className="px-6 py-4 text-xs font-semibold text-zinc-400 uppercase tracking-wider">Progress</th>
              <th className="px-6 py-4 text-xs font-semibold text-zinc-400 uppercase tracking-wider">Assigned</th>
              <th className="px-6 py-4 text-xs font-semibold text-zinc-400 uppercase tracking-wider text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {projects.map((proj: any) => (
              <tr key={proj.id} className="hover:bg-zinc-900/30 transition-colors group">
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/10 flex items-center justify-center">
                      <FolderKanban size={16} className="text-indigo-400" />
                    </div>
                    <div>
                      <div className="font-mono text-xs text-zinc-400">{proj.id.split('-')[0]}</div>
                      <div className="text-xs text-zinc-500 mt-0.5">Req: {proj.request_id.split('-')[0]}</div>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="text-sm font-medium text-white">{proj.organization_id}</div>
                </td>
                <td className="px-6 py-4">
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                    proj.status === 'in_development' ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' :
                    proj.status === 'qa' ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20' :
                    proj.status === 'deployed' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                    'bg-zinc-800 text-zinc-300 border-zinc-700'
                  }`}>
                    {proj.status.replace('_', ' ').toUpperCase()}
                  </span>
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-full bg-zinc-800 rounded-full h-1.5 max-w-[100px]">
                      <div className="bg-indigo-500 h-1.5 rounded-full" style={{ width: `${proj.completion_pct}%` }}></div>
                    </div>
                    <span className="text-xs font-medium text-zinc-300">{proj.completion_pct}%</span>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-xs text-zinc-400" title="Unassigned">
                    <User size={12} />
                  </div>
                </td>
                <td className="px-6 py-4 text-right">
                  <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button className="p-1.5 text-zinc-400 hover:text-indigo-400 hover:bg-indigo-500/10 rounded transition-colors" title="Open Workspace">
                      <Settings size={18} />
                    </button>
                    <button className="p-1.5 text-zinc-400 hover:text-emerald-400 hover:bg-emerald-500/10 rounded transition-colors" title="Test Agent">
                      <PlayCircle size={18} />
                    </button>
                    <button className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded transition-colors">
                      <MoreVertical size={18} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}

            {projects.length === 0 && (
              <tr>
                <td colSpan={6} className="px-6 py-12 text-center text-zinc-500 text-sm">
                  No active projects found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
