import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarDays,
  ClipboardList,
  CreditCard,
  Database,
  FileText,
  Home,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Pill,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Stethoscope,
  Tv,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ENV } from '@/config/env';
import { ROLE_LABEL, type UserRole } from '@/config/permissions';
import { DOCTOR_STATUS_META } from '@/domain/queue';
import { services } from '@/services';
import { BrandLogo } from '@/components/common/BrandLogo';
import { CommandPalette } from '@/components/common/CommandPalette';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog, Modal } from '@/components/ui/Overlays';
import { FormField, Input } from '@/components/ui/FormControls';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { notifyDataChanged, useAsyncData } from '@/hooks/useClinicData';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
}

const NAV_BY_ROLE: Record<UserRole, NavItem[]> = {
  patient: [
    { to: '/patient', label: 'Home', icon: <Home className="h-3.5 w-3.5" />, end: true },
    { to: '/patient/appointments', label: 'Visits', icon: <CalendarDays className="h-3.5 w-3.5" /> },
    { to: '/patient/prescriptions', label: 'Rx', icon: <FileText className="h-3.5 w-3.5" /> },
    { to: '/patient/bills', label: 'Bills', icon: <Receipt className="h-3.5 w-3.5" /> },
    { to: '/patient/profile', label: 'Profile', icon: <User className="h-3.5 w-3.5" /> },
  ],
  doctor: [
    { to: '/doctor', label: 'Overview', icon: <LayoutDashboard className="h-3.5 w-3.5" />, end: true },
    { to: '/doctor/queue', label: "Today's Queue", icon: <Stethoscope className="h-3.5 w-3.5" /> },
    { to: '/doctor/patients', label: 'Patients', icon: <Users className="h-3.5 w-3.5" /> },
    { to: '/doctor/prescriptions', label: 'Rx History', icon: <FileText className="h-3.5 w-3.5" /> },
    { to: '/queue-display', label: 'TV Screen', icon: <Tv className="h-3.5 w-3.5" /> },
  ],
  pharmacy: [
    { to: '/pharmacy', label: 'Dispense', icon: <Pill className="h-3.5 w-3.5" />, end: true },
    { to: '/pharmacy/inventory', label: 'Inventory', icon: <Package className="h-3.5 w-3.5" /> },
    { to: '/pharmacy/alerts', label: 'Alerts', icon: <AlertTriangle className="h-3.5 w-3.5" /> },
    { to: '/pharmacy/bills', label: 'Bills', icon: <CreditCard className="h-3.5 w-3.5" /> },
  ],
  admin: [
    { to: '/admin', label: 'Overview', icon: <LayoutDashboard className="h-3.5 w-3.5" />, end: true },
    { to: '/admin/patients', label: 'Patients', icon: <Users className="h-3.5 w-3.5" /> },
    { to: '/admin/appointments', label: 'Visits', icon: <CalendarDays className="h-3.5 w-3.5" /> },
    { to: '/admin/staff', label: 'Staff', icon: <UserCheck className="h-3.5 w-3.5" /> },
    { to: '/admin/reports', label: 'Reports', icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { to: '/admin/audit', label: 'Audit', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
    { to: '/admin/settings', label: 'Settings', icon: <Settings className="h-3.5 w-3.5" /> },
  ],
};

export const DashboardLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [demoInfoOpen, setDemoInfoOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const role: UserRole = user?.role ?? 'patient';
  const navItems = NAV_BY_ROLE[role];
  const isPatient = role === 'patient';

  const { data: statusRes } = useAsyncData(() => services.clinic.getDoctorStatus(), []);
  const { data: auditRes } = useAsyncData(
    () => services.audit.list({ limit: 5 }),
    [role],
    { enabled: role === 'admin' }
  );

  const doctorStatusMeta = DOCTOR_STATUS_META[statusRes?.data ?? 'on_time'];
  const recentAudits = auditRes?.data ?? [];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const closePopovers = () => {
    setNotifOpen(false);
    setDemoInfoOpen(false);
    setUserMenuOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleReset = async () => {
    await services.clinic.resetDemoData();
    notifyDataChanged();
    setResetConfirmOpen(false);
    closePopovers();
    toast.success('Demo data reset', 'All visits, stock batches, and bills restored.');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSaving(true);
    try {
      await services.auth.changePassword(currPw, newPw);
      toast.success('Password updated', 'Please sign in again with your new password.');
      setPwOpen(false);
      setCurrPw('');
      setNewPw('');
      await logout();
      navigate('/login');
    } catch (err) {
      toast.error('Could not update password', err instanceof Error ? err.message : undefined);
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 px-3 pt-3 sm:px-6 no-print">
        <div className="glass-pill mx-auto flex h-16 max-w-content items-center justify-between gap-3 rounded-full border border-line/90 px-4 shadow-card sm:px-5">
          <div className="flex items-center gap-2.5 shrink-0">
            {!isPatient && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-full p-2 text-ink hover:bg-subtle md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
            <Link to="/">
              <BrandLogo />
            </Link>
          </div>

          <nav
            className="hidden items-center gap-0.5 rounded-full bg-subtle/75 p-1 md:flex overflow-x-auto max-w-[54vw]"
            aria-label="Portal navigation"
          >
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-primary text-ink-inverse shadow-sm'
                      : 'text-ink-secondary hover:bg-surface/60 hover:text-ink'
                  }`
                }
              >
                {item.icon}
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            {ENV.useMocks && (
              <div className="relative hidden xl:block">
                <button
                  type="button"
                  onClick={() => {
                    const next = !demoInfoOpen;
                    closePopovers();
                    setDemoInfoOpen(next);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-warm/30 bg-warm-soft px-3 py-1.5 text-[11px] font-semibold text-warm hover:bg-warm/15"
                >
                  <Database className="h-3 w-3" />
                  Demo Data
                </button>
                {demoInfoOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-card border border-line bg-surface p-4 shadow-elevated text-xs space-y-2">
                    <div className="font-serif text-sm font-semibold text-ink">Running on Local Browser Storage</div>
                    <p className="text-ink-secondary leading-relaxed">
                      No MongoDB database is connected yet. Sample names come from{' '}
                      <code className="rounded bg-subtle px-1 py-0.5 text-[11px]">src/services/mock/seed.ts</code>{' '}
                      and clinic info from{' '}
                      <code className="rounded bg-subtle px-1 py-0.5 text-[11px]">src/config/clinic.ts</code>.
                    </p>
                    <button
                      type="button"
                      onClick={() => { closePopovers(); setResetConfirmOpen(true); }}
                      className="inline-flex items-center gap-1.5 text-warm font-semibold hover:underline pt-1"
                    >
                      <RefreshCw className="h-3 w-3" /> Reset seeded data
                    </button>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Quick search"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs text-ink-muted hover:border-line-strong hover:text-ink"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Search</span>
              <kbd className="hidden lg:inline rounded bg-subtle px-1.5 py-0.5 text-[10px]">⌘K</kbd>
            </button>

            {(role === 'doctor' || role === 'admin' || role === 'pharmacy') && (
              <span className="hidden sm:inline-flex">
                <Badge tone={doctorStatusMeta.tone}>
                  <Activity className="h-3 w-3" />
                  {doctorStatusMeta.shortLabel}
                </Badge>
              </span>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  closePopovers();
                  setNotifOpen(next);
                }}
                aria-label="Notifications"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-ink-secondary hover:bg-subtle hover:text-ink"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-warm" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-card border border-line bg-surface p-3.5 shadow-elevated">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-serif text-sm font-semibold text-ink">Clinic Activity</span>
                    <button type="button" onClick={closePopovers} className="text-[11px] font-medium text-primary">Close</button>
                  </div>
                  <ul className="space-y-2 text-xs">
                    {recentAudits.length === 0 ? (
                      <li className="rounded-control bg-canvas px-3 py-2 text-ink-muted">No recent alerts.</li>
                    ) : (
                      recentAudits.map((a) => (
                        <li key={a.id} className="rounded-control bg-canvas px-3 py-2 text-ink-secondary">
                          <span className="font-semibold text-ink">{a.actorName}:</span> {a.summary}
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !userMenuOpen;
                  closePopovers();
                  setUserMenuOpen(next);
                }}
                className="flex h-9 items-center gap-2 rounded-full border border-line bg-surface pl-1.5 pr-3 text-xs font-semibold text-ink hover:bg-subtle/60"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-ink-inverse">
                  {(user?.name ?? 'U').slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[100px] truncate">{ROLE_LABEL[role]}</span>
              </button>
              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-card border border-line bg-surface p-1.5 shadow-elevated">
                  <div className="border-b border-line px-3 py-2.5">
                    <div className="text-xs font-semibold text-ink">{user?.name}</div>
                    <div className="text-[11px] text-ink-muted">{user?.email} • {ROLE_LABEL[role]}</div>
                  </div>
                  <Link to="/" onClick={closePopovers} className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-xs text-ink hover:bg-subtle/70">
                    <ClipboardList className="h-3.5 w-3.5" /> Public Clinic Site
                  </Link>
                  <button type="button" onClick={() => { closePopovers(); setPwOpen(true); }} className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-xs text-ink hover:bg-subtle/70">
                    <KeyRound className="h-3.5 w-3.5" /> Change Password
                  </button>
                  {ENV.useMocks && (
                    <button type="button" onClick={() => { closePopovers(); setResetConfirmOpen(true); }} className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-xs text-warm hover:bg-warm-soft">
                      <RefreshCw className="h-3.5 w-3.5" /> Reset Demo Data
                    </button>
                  )}
                  <button type="button" onClick={handleLogout} className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-xs text-status-danger hover:bg-status-danger-bg">
                    <LogOut className="h-3.5 w-3.5" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {!isPatient && mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden no-print">
          <div className="fixed inset-0 bg-ink/45 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 flex h-full w-72 flex-col bg-sidebar text-ink-inverse shadow-elevated p-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <BrandLogo inverted />
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-ink-inverse/70">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-4 flex-1 space-y-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium ${
                      isActive ? 'bg-warm text-white' : 'text-ink-inverse/80 hover:bg-sidebar-hover'
                    }`
                  }
                >
                  {item.icon}
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>
        </div>
      )}

      <main className={`flex-1 px-4 py-6 sm:px-6 sm:py-8 ${isPatient ? 'pb-24 md:pb-8' : ''}`}>
        <div className="mx-auto w-full max-w-content">
          <Outlet />
        </div>
      </main>

      {isPatient && (
        <nav
          className="glass-pill fixed bottom-3 left-3 right-3 z-40 grid grid-cols-5 rounded-full border border-line p-1.5 shadow-elevated md:hidden no-print"
          aria-label="Mobile patient navigation"
        >
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[10px] font-semibold transition-colors ${
                  isActive ? 'bg-primary text-ink-inverse' : 'text-ink-muted'
                }`
              }
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </nav>
      )}

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <ConfirmDialog
        open={resetConfirmOpen}
        title="Reset demo data?"
        message="This clears all local changes and restores the original seeded patients, appointments, batches, and bills."
        confirmLabel="Reset Data"
        danger
        onConfirm={handleReset}
        onCancel={() => setResetConfirmOpen(false)}
      />

      <Modal open={pwOpen} onClose={() => setPwOpen(false)} title="Change Password" size="sm">
        <form onSubmit={handleChangePassword} className="space-y-3.5">
          <FormField label="Current Password" required>
            <Input required type="password" value={currPw} onChange={(e) => setCurrPw(e.target.value)} autoComplete="current-password" />
          </FormField>
          <FormField label="New Password" required hint="Minimum 8 characters. Signs out other devices.">
            <Input required minLength={8} type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPwOpen(false)} className="rounded-full border border-line-strong px-4 py-2 text-xs font-semibold text-ink hover:bg-subtle">
              Cancel
            </button>
            <button type="submit" disabled={pwSaving} className="rounded-full bg-primary px-5 py-2 text-xs font-semibold text-ink-inverse hover:bg-primary-hover disabled:opacity-50">
              {pwSaving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
