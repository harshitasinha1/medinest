import React, { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Calendar, LogOut, Menu, Phone, X } from 'lucide-react';
import { CLINIC_CONFIG } from '@/config/clinic';
import { ROLE_HOME_ROUTE, ROLE_LABEL } from '@/config/permissions';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';

const publicLinks = [
  { to: '/', label: 'Home', end: true },
  { to: '/about', label: 'Doctor' },
  { to: '/services', label: 'Services' },
  { to: '/timings', label: 'Hours & Fees' },
  { to: '/contact', label: 'Contact' },
];

export const PublicLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
  };

  return (
    <div className="flex min-h-screen flex-col">
      {/* Floating Editorial Capsule Header */}
      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6 no-print">
        <div className="glass-pill mx-auto flex h-16 max-w-content items-center justify-between rounded-full border border-line/90 px-4 shadow-card sm:px-5">
          <Link to="/" className="shrink-0">
            <BrandLogo />
          </Link>

          <nav className="hidden items-center gap-1 rounded-full bg-subtle/60 p-1 md:flex" aria-label="Primary navigation">
            {publicLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  `rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-primary text-ink-inverse shadow-sm'
                      : 'text-ink-secondary hover:text-ink'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <>
                <Link to={ROLE_HOME_ROUTE[user.role]}>
                  <Button variant="outline" size="sm">{ROLE_LABEL[user.role]} Portal</Button>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleLogout}
                  leftIcon={<LogOut className="h-3.5 w-3.5" />}
                  title={`Signed in as ${user.name}`}
                >
                  Sign Out
                </Button>
              </>
            ) : (
              <Link to="/login">
                <Button variant="ghost" size="sm">Staff / Patient Login</Button>
              </Link>
            )}
            <Link to="/book">
              <Button variant="warm" size="sm" leftIcon={<Calendar className="h-3.5 w-3.5" />}>
                Book Visit
              </Button>
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="rounded-full p-2 text-ink md:hidden hover:bg-subtle"
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="mt-2 rounded-card border border-line bg-surface p-3 shadow-elevated md:hidden">
            <nav className="flex flex-col gap-1">
              {publicLinks.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={link.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `rounded-control px-3.5 py-2.5 text-sm font-medium ${
                      isActive ? 'bg-primary-soft text-primary' : 'text-ink-secondary'
                    }`
                  }
                >
                  {link.label}
                </NavLink>
              ))}
              <div className="mt-2 flex flex-col gap-2 border-t border-line pt-3">
                {user ? (
                  <>
                    <Link to={ROLE_HOME_ROUTE[user.role]} onClick={() => setMobileOpen(false)}>
                      <Button variant="outline" className="w-full">{ROLE_LABEL[user.role]} Portal</Button>
                    </Link>
                    <Button variant="ghost" className="w-full" onClick={handleLogout} leftIcon={<LogOut className="h-4 w-4" />}>
                      Sign Out ({user.name})
                    </Button>
                  </>
                ) : (
                  <Link to="/login" onClick={() => setMobileOpen(false)}>
                    <Button variant="outline" className="w-full">Sign In</Button>
                  </Link>
                )}
                <Link to="/book" onClick={() => setMobileOpen(false)}>
                  <Button variant="warm" className="w-full" leftIcon={<Calendar className="h-4 w-4" />}>
                    Book Visit
                  </Button>
                </Link>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-10 border-t border-line bg-sidebar text-ink-inverse no-print">
        <div className="mx-auto grid max-w-content gap-8 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          <div className="space-y-3">
            <BrandLogo inverted />
            <p className="text-xs leading-relaxed text-ink-inverse/70">
              {CLINIC_CONFIG.brand.wordmarkSubtitle}. Unhurried family consultations paired with transparent batch-verified dispensing.
            </p>
          </div>
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-inverse/55">Explore</h3>
            <ul className="mt-3 space-y-2 text-sm text-ink-inverse/85">
              <li><Link to="/about" className="hover:text-white">About {CLINIC_CONFIG.doctor.name}</Link></li>
              <li><Link to="/services" className="hover:text-white">Services & Care</Link></li>
              <li><Link to="/timings" className="hover:text-white">Timings & Fees</Link></li>
              <li><Link to="/queue-display" className="hover:text-white">Live Queue Screen</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-inverse/55">Clinic Hours</h3>
            <ul className="mt-3 space-y-2 text-xs text-ink-inverse/80">
              {CLINIC_CONFIG.timings.schedule.map((s) => (
                <li key={s.day}>
                  <div className="font-semibold text-ink-inverse">{s.day}</div>
                  <div className="text-ink-inverse/70">{s.morning}{s.evening !== 'Closed' ? ` • ${s.evening}` : ''}</div>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-inverse/55">Location</h3>
            <p className="mt-3 text-xs leading-relaxed text-ink-inverse/80">
              {CLINIC_CONFIG.contact.addressLine1}<br />
              {CLINIC_CONFIG.contact.addressLine2}
            </p>
            <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-inverse tabular-nums">
              <Phone className="h-3.5 w-3.5 text-warm" /> {CLINIC_CONFIG.contact.phone}
            </p>
          </div>
        </div>
        <div className="border-t border-white/10 py-4 text-center text-xs text-ink-inverse/55">
          © {new Date().getFullYear()} {CLINIC_CONFIG.brand.name}. Designed for calm, neighborhood healthcare.
        </div>
      </footer>
    </div>
  );
};
