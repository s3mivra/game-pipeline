import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, FolderKanban, PlusSquare, Workflow, Bot, Boxes, Mountain, Package, FlaskConical, ScrollText, Plug, Settings, ShieldCheck, Gauge } from 'lucide-react';
import { useApi, useLiveRefresh } from '../lib/hooks.js';

const NAV = [
  ['/', 'Overview', LayoutDashboard], ['/projects', 'Projects', FolderKanban], ['/create', 'Create Game', PlusSquare],
  ['/pipeline', 'Pipeline', Workflow], ['/workforce', 'AI Workforce', Bot], ['/assets', 'Asset Library', Boxes],
  ['/environment', 'Environment Builder', Mountain], ['/builds', 'Build Manager', Package], ['/qa', 'QA and Testing', FlaskConical],
  ['/approvals', 'Approvals', ShieldCheck], ['/activity', 'Activity Logs', ScrollText], ['/integrations', 'Integrations', Plug], ['/usage', 'Usage', Gauge], ['/settings', 'Settings', Settings],
];

export function Layout() {
  const { data: engine, refresh } = useApi('/engine');
  const { data: approvals, refresh: refreshApprovals } = useApi('/approvals?status=pending');
  useLiveRefresh(['task', 'agentRun'], refresh, 1000);
  useLiveRefresh(['approval'], refreshApprovals);
  return (
    <div className="flex h-full">
      <aside className="flex w-56 shrink-0 flex-col border-r border-neutral-800 bg-neutral-950">
        <div className="border-b border-neutral-800 px-4 py-3">
          <div className="text-sm font-semibold text-white">Semivra <span className="text-accent">Studio</span></div>
          <div className="mt-0.5 text-[11px] text-neutral-500">{engine ? `${engine.running} task(s) running${engine.paused ? ' · engine paused' : ''}` : 'connecting…'}</div>
        </div>
        <nav className="flex-1 overflow-y-auto py-2">
          {NAV.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `mx-2 flex items-center gap-2 rounded px-2 py-1.5 text-xs ${isActive ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200'}`}>
              <Icon className="h-3.5 w-3.5" />
              <span className="flex-1">{label}</span>
              {to === '/approvals' && approvals?.length > 0 && <span className="rounded-sm bg-accent px-1.5 text-[10px] font-semibold text-white">{approvals.length}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-neutral-800 px-4 py-2 text-[11px] text-neutral-600">DB: {engine?.db ?? '…'}</div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col overflow-y-auto"><Outlet /></main>
    </div>
  );
}
