import React, { useState } from 'react';
import { useAuth } from '@/app/auth/AuthContext';
import { NotificationCenter } from '@/features/notifications/NotificationCenter';
import { ChangePasswordModal } from '@/features/auth/ChangePasswordModal';
import { AiAssistantDrawer } from '@/features/ai/AiAssistantDrawer';
import { Badge } from '@/components/ui/Badge';
import {
  Truck,
  LayoutDashboard,
  CalendarCheck,
  ClipboardList,
  Wrench,
  Receipt,
  Users,
  ShieldCheck,
  LogOut,
  KeyRound,
  Menu,
  X,
  Building2,
  ChevronRight,
  Database,
  Sparkles,
} from 'lucide-react';

export interface AppLayoutProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

export function AppLayout({ currentPath, onNavigate, children }: AppLayoutProps) {
  const { user, organization, logout } = useAuth();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);

  const role = user?.role || 'CUSTOMER';

  // Role-based navigation items
  const navItems = [
    {
      label: 'Dashboard',
      path: '/dashboard',
      icon: LayoutDashboard,
      roles: ['ADMIN'],
    },
    {
      label: 'Fleet Equipment',
      path: '/equipment',
      icon: Truck,
      roles: ['ADMIN', 'STAFF', 'CUSTOMER'],
    },
    {
      label: role === 'CUSTOMER' ? 'My Bookings' : 'Bookings & Queue',
      path: '/bookings',
      icon: CalendarCheck,
      roles: ['ADMIN', 'STAFF', 'CUSTOMER'],
    },
    {
      label: 'Yard Operations',
      path: '/rentals',
      icon: ClipboardList,
      roles: ['ADMIN', 'STAFF'],
    },
    {
      label: 'Maintenance',
      path: '/maintenance',
      icon: Wrench,
      roles: ['ADMIN', 'STAFF'],
    },
    {
      label: 'Invoices & Payments',
      path: '/billing',
      icon: Receipt,
      roles: ['ADMIN', 'STAFF', 'CUSTOMER'],
    },
    {
      label: 'Knowledge Base',
      path: '/knowledge-base',
      icon: Database,
      roles: ['ADMIN', 'STAFF'],
    },
    {
      label: 'Staff Management',
      path: '/staff',
      icon: Users,
      roles: ['ADMIN'],
    },
    {
      label: 'Audit Trail',
      path: '/audit',
      icon: ShieldCheck,
      roles: ['ADMIN'],
    },
  ].filter((item) => item.roles.includes(role));

  const handleNavClick = (path: string) => {
    onNavigate(path);
    setIsMobileMenuOpen(false);
  };

  const getPageTitle = () => {
    const active = navItems.find((n) => n.path === currentPath);
    return active?.label || 'FleetOps';
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row relative">
      {/* Mobile Header Bar */}
      <div className="md:hidden bg-slate-900 text-white px-4 py-3 flex items-center justify-between border-b border-slate-800 sticky top-0 z-40">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center font-black">
            <Truck className="w-5 h-5" />
          </div>
          <span className="font-bold text-base tracking-tight">Fleet<span className="text-amber-400">Ops</span></span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsAiDrawerOpen(true)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs shadow-xs"
            title="Ask FleetOps AI"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI</span>
          </button>
          <NotificationCenter />
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Sidebar Desktop / Mobile Drawer */}
      <aside
        className={`fixed md:sticky top-0 inset-y-0 left-0 z-50 w-64 bg-slate-900 text-slate-300 flex flex-col transition-transform duration-200 ease-in-out border-r border-slate-800 ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Brand Logo & Tenant Badge */}
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black shadow-md shadow-amber-500/10">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-white">
                Fleet<span className="text-amber-400">Ops</span>
              </span>
              <p className="text-[10px] tracking-wider uppercase text-slate-400 font-semibold">Equipment SaaS</p>
            </div>
          </div>

          {/* Current Organization Info */}
          {organization && (
            <div className="bg-slate-800/80 rounded-lg p-2.5 flex items-center gap-2 border border-slate-700/50">
              <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">{organization.name}</p>
                <p className="text-[10px] text-slate-400 truncate">org: {organization.slug}</p>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentPath === item.path;
            return (
              <button
                key={item.path}
                onClick={() => handleNavClick(item.path)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-all group ${
                  isActive
                    ? 'bg-amber-500 text-slate-950 shadow-sm font-bold'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 transition-colors ${isActive ? 'text-slate-950' : 'text-slate-400 group-hover:text-amber-400'}`} />
                <span className="flex-1 text-left">{item.label}</span>
                {isActive && <ChevronRight className="w-3.5 h-3.5 text-slate-950" />}
              </button>
            );
          })}
        </nav>

        {/* User Profile & Account Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/40">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-amber-400 uppercase">
              {user?.name?.slice(0, 2) || 'US'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{user?.name || 'User'}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <Badge status={role} className="text-[9px] px-1.5 py-0" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
            <button
              onClick={() => setIsPasswordModalOpen(true)}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Change Password"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Password</span>
            </button>
            <button
              onClick={() => logout()}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 transition-colors"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Top Header Bar */}
        <header className="hidden md:flex h-16 bg-white border-b border-slate-200/80 px-8 items-center justify-between sticky top-0 z-30 shadow-xs">
          <div>
            <h1 className="text-lg font-bold text-slate-900 tracking-tight">{getPageTitle()}</h1>
            <p className="text-xs text-slate-500">Fleet Operations &bull; {organization?.name || 'Multi-Tenant'}</p>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsAiDrawerOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 border border-amber-300 font-bold text-xs transition-all shadow-2xs hover:shadow-xs group cursor-pointer"
              title="Ask FleetOps AI"
            >
              <Sparkles className="w-4 h-4 text-amber-600 group-hover:scale-110 transition-transform" />
              <span>Ask FleetOps AI</span>
              <span className="text-[10px] font-mono bg-white px-1.5 py-0.5 rounded border border-amber-200 text-amber-800">
                RAG
              </span>
            </button>
            <NotificationCenter />
            <div className="h-6 w-px bg-slate-200" />
            <div className="flex items-center gap-2.5">
              <div className="text-right">
                <p className="text-xs font-semibold text-slate-800">{user?.name}</p>
                <p className="text-[10px] text-slate-500">{user?.email}</p>
              </div>
              <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-900 border border-amber-300 flex items-center justify-center text-xs font-bold uppercase">
                {user?.name?.slice(0, 2) || 'U'}
              </div>
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <div className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          {children}
        </div>
      </main>

      {/* Floating Action Button for AI Assistant */}
      <button
        onClick={() => setIsAiDrawerOpen(true)}
        className="fixed bottom-6 right-6 z-40 p-3.5 rounded-full bg-slate-900 text-amber-400 hover:bg-slate-800 border border-slate-700 shadow-xl shadow-slate-950/20 hover:scale-105 active:scale-95 transition-all flex items-center gap-2 group cursor-pointer"
        title="Open FleetOps AI Assistant"
        aria-label="Open AI Assistant"
      >
        <Sparkles className="w-5 h-5 group-hover:rotate-12 transition-transform" />
        <span className="hidden sm:inline font-bold text-xs text-white">Ask AI</span>
      </button>

      {/* AI Assistant Drawer */}
      <AiAssistantDrawer isOpen={isAiDrawerOpen} onClose={() => setIsAiDrawerOpen(false)} />

      {/* Password Change Modal */}
      <ChangePasswordModal isOpen={isPasswordModalOpen} onClose={() => setIsPasswordModalOpen(false)} />
    </div>
  );
}
