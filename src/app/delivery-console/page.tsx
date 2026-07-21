import React from 'react';
import { 
  FolderKanban, 
  Inbox, 
  Code2, 
  TestTube, 
  CheckCircle, 
  Rocket,
  Clock,
  AlertCircle
} from 'lucide-react';
import Link from 'next/link';

export const metadata = {
  title: 'Delivery Dashboard — KantaSwara',
};

// Mock data to scaffold the dashboard UI rapidly before wiring to Supabase
const METRICS = [
  { label: 'Pending Requirements', value: '12', icon: Inbox, color: 'text-blue-500', bg: 'bg-blue-500/10' },
  { label: 'Agents in Development', value: '8', icon: Code2, color: 'text-indigo-500', bg: 'bg-indigo-500/10' },
  { label: 'QA Pending', value: '5', icon: TestTube, color: 'text-yellow-500', bg: 'bg-yellow-500/10' },
  { label: 'Deployment Queue', value: '3', icon: Rocket, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
];

export default function DeliveryDashboardPage() {
  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-white">Dashboard Overview</h1>
        <p className="text-zinc-400 mt-2 text-sm">
          Welcome to the AI Delivery Workspace. Manage your projects, requirements, and deployments.
        </p>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {METRICS.map((metric) => {
          const Icon = metric.icon;
          return (
            <div key={metric.label} className="bg-zinc-950 border border-zinc-800 rounded-xl p-5 hover:border-zinc-700 transition-colors">
              <div className="flex justify-between items-start">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${metric.bg}`}>
                  <Icon size={20} className={metric.color} />
                </div>
                <span className="text-2xl font-bold text-white">{metric.value}</span>
              </div>
              <h3 className="text-zinc-400 text-sm font-medium mt-4">{metric.label}</h3>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column (Wider) */}
        <div className="lg:col-span-2 space-y-8">
          
          {/* My Assigned Projects */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <FolderKanban className="w-5 h-5 text-indigo-400" />
                My Assigned Projects
              </h2>
              <Link href="/delivery-console/projects" className="text-sm text-indigo-400 hover:text-indigo-300">
                View all &rarr;
              </Link>
            </div>
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-900/50">
                    <th className="px-5 py-3 text-xs font-semibold text-zinc-400 uppercase tracking-wider">Project / Org</th>
                    <th className="px-5 py-3 text-xs font-semibold text-zinc-400 uppercase tracking-wider">Stage</th>
                    <th className="px-5 py-3 text-xs font-semibold text-zinc-400 uppercase tracking-wider">Target Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800">
                  <tr className="hover:bg-zinc-900/50 transition-colors">
                    <td className="px-5 py-4">
                      <div className="font-medium text-white text-sm">Customer Support Bot</div>
                      <div className="text-xs text-zinc-500 mt-0.5">Acme Corp</div>
                    </td>
                    <td className="px-5 py-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-indigo-500/10 text-indigo-400 border-indigo-500/20">
                        Knowledge Configuration
                      </span>
                    </td>
                    <td className="px-5 py-4 text-sm text-zinc-400">Oct 24, 2026</td>
                  </tr>
                  <tr className="hover:bg-zinc-900/50 transition-colors">
                    <td className="px-5 py-4">
                      <div className="font-medium text-white text-sm">Outbound Sales Lead Gen</div>
                      <div className="text-xs text-zinc-500 mt-0.5">Global Tech</div>
                    </td>
                    <td className="px-5 py-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-yellow-500/10 text-yellow-400 border-yellow-500/20">
                        QA Pending
                      </span>
                    </td>
                    <td className="px-5 py-4 text-sm text-zinc-400 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 text-red-400" />
                      <span className="text-red-400">Oct 21, 2026</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Recent Change Requests */}
          <section>
            <h2 className="text-lg font-semibold text-white flex items-center gap-2 mb-4">
              <CheckCircle className="w-5 h-5 text-emerald-400" />
              Recent Change Requests
            </h2>
            <div className="space-y-3">
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 flex items-start gap-4 hover:border-zinc-700 transition-colors cursor-pointer">
                <div className="w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center flex-shrink-0 mt-1">
                  <div className="w-2 h-2 rounded-full bg-blue-500" />
                </div>
                <div>
                  <h4 className="text-sm font-medium text-white">Update Greeting Prompt</h4>
                  <p className="text-xs text-zinc-400 mt-1">Acme Corp requested to modify the holiday greeting script before Nov 1st.</p>
                  <div className="flex items-center gap-4 mt-3 text-xs text-zinc-500">
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> 2 hours ago</span>
                    <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">Prompt Config</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

        </div>

        {/* Right Column (Narrow) */}
        <div className="space-y-8">
          
          {/* Upcoming Deadlines */}
          <section>
            <h2 className="text-lg font-semibold text-white mb-4">Upcoming Deliveries</h2>
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-4">
              <div className="flex justify-between items-center">
                <div>
                  <div className="text-sm font-medium text-white">Staging Deployment</div>
                  <div className="text-xs text-zinc-500">Global Tech</div>
                </div>
                <div className="text-sm font-semibold text-yellow-400">Today</div>
              </div>
              <div className="flex justify-between items-center">
                <div>
                  <div className="text-sm font-medium text-white">Production Launch</div>
                  <div className="text-xs text-zinc-500">Acme Corp</div>
                </div>
                <div className="text-sm font-semibold text-emerald-400">In 3 days</div>
              </div>
            </div>
          </section>

          {/* Today's Tasks */}
          <section>
            <h2 className="text-lg font-semibold text-white mb-4">Today's Tasks</h2>
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4">
              <ul className="space-y-4">
                <li className="flex items-start gap-3">
                  <input type="checkbox" className="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-indigo-500 focus:ring-indigo-500" />
                  <span className="text-sm text-zinc-300">Review new requirement from HealthPlus Inc.</span>
                </li>
                <li className="flex items-start gap-3">
                  <input type="checkbox" className="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-indigo-500 focus:ring-indigo-500" />
                  <span className="text-sm text-zinc-300">Configure CRM Webhook integration for Acme Corp project</span>
                </li>
                <li className="flex items-start gap-3">
                  <input type="checkbox" className="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-indigo-500 focus:ring-indigo-500" />
                  <span className="text-sm text-zinc-300">Run latency test on Global Tech outbound agent</span>
                </li>
              </ul>
            </div>
          </section>

        </div>

      </div>
    </div>
  );
}
