import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Pill, Search, Stethoscope, User } from 'lucide-react';
import { services } from '@/services';
import { useAuth } from '@/context/AuthContext';
import type { Medicine, Patient } from '@/types/models';

export const CommandPalette: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !user) return;
    let active = true;
    const tasks: Promise<void>[] = [];
    if (user.role === 'doctor' || user.role === 'pharmacy' || user.role === 'admin') {
      tasks.push(
        services.patients
          .list({ limit: 50 })
          .then((r) => { if (active) setPatients(r.data); })
          .catch(() => {})
      );
      tasks.push(
        services.inventory
          .listMedicines({ limit: 50 })
          .then((r) => { if (active) setMedicines(r.data); })
          .catch(() => {})
      );
    }
    void Promise.all(tasks);
    return () => { active = false; };
  }, [open, user]);

  const results = useMemo(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase();
    const items: Array<{ id: string; label: string; subtitle: string; icon: React.ReactNode; to: string }> = [];

    if (user?.role === 'doctor' || user?.role === 'admin') {
      items.push(
        { id: 'act-q', label: "Today's Queue", subtitle: 'Manage check-ins & walk-ins', icon: <Stethoscope className="h-4 w-4 text-primary" />, to: '/doctor/queue' },
        { id: 'act-tv', label: 'Open TV Queue Display', subtitle: 'Full-screen waiting room view', icon: <Calendar className="h-4 w-4 text-warm" />, to: '/queue-display' }
      );
    }
    if (user?.role === 'pharmacy' || user?.role === 'admin') {
      items.push(
        { id: 'act-rx', label: 'Dispense Queue', subtitle: 'Pending prescriptions', icon: <Pill className="h-4 w-4 text-primary" />, to: '/pharmacy' },
        { id: 'act-al', label: 'Stock & Expiry Alerts', subtitle: 'Low stock, 30d/90d, expired', icon: <Pill className="h-4 w-4 text-warm" />, to: '/pharmacy/alerts' }
      );
    }

    for (const p of patients) {
      items.push({
        id: `p-${p.id}`,
        label: p.name,
        subtitle: `${p.uhid} • ${p.phone}`,
        icon: <User className="h-4 w-4 text-ink-muted" />,
        to: user?.role === 'doctor' ? '/doctor/patients' : '/admin/patients',
      });
    }

    for (const m of medicines) {
      items.push({
        id: `m-${m.id}`,
        label: m.name,
        subtitle: `${m.genericName} • ${m.category}`,
        icon: <Pill className="h-4 w-4 text-ink-muted" />,
        to: '/pharmacy/inventory',
      });
    }

    if (!q) return items.slice(0, 8);
    return items
      .filter((i) => i.label.toLowerCase().includes(q) || i.subtitle.toLowerCase().includes(q))
      .slice(0, 10);
  }, [open, query, user?.role, patients, medicines]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-20 no-print" role="dialog" aria-modal="true" aria-label="Quick switcher">
      <div className="fixed inset-0 bg-ink/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-card border border-line bg-surface shadow-elevated">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Search className="h-4 w-4 text-ink-muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to patient, medicine, or clinic action..."
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <kbd className="rounded border border-line bg-subtle px-1.5 py-0.5 text-[10px] text-ink-muted">ESC</kbd>
        </div>
        <ul className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-ink-muted">No matching records.</li>
          ) : (
            results.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    navigate(item.to);
                    onClose();
                  }}
                  className="flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left hover:bg-subtle"
                >
                  {item.icon}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-ink">{item.label}</div>
                    <div className="truncate text-xs text-ink-muted">{item.subtitle}</div>
                  </div>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
};
