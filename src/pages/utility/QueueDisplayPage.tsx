import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Clock, Moon, Sun, Volume2, VolumeX } from 'lucide-react';
import { CLINIC_CONFIG } from '@/config/clinic';
import { DOCTOR_STATUS_META } from '@/domain/queue';
import { services } from '@/services';
import { useAsyncData } from '@/hooks/useClinicData';

export const QueueDisplayPage: React.FC = () => {
  const [now, setNow] = useState(new Date());
  const [soundOn, setSoundOn] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const { data: res } = useAsyncData(
    () => services.clinic.getPublicQueue(),
    [],
    { pollIntervalMs: 8000 }
  );

  const snapshot = res?.data;
  const current = snapshot?.current ?? null;
  const nextThree = snapshot?.nextThree ?? [];
  const docMeta = DOCTOR_STATUS_META[snapshot?.doctorStatus ?? 'on_time'];

  return (
    <div
      className={`flex min-h-screen flex-col justify-between p-6 sm:p-10 lg:p-14 transition-colors ${
        dark ? 'bg-sidebar text-ink-inverse' : 'bg-canvas text-ink'
      }`}
    >
      <div className={`flex flex-wrap items-center justify-between gap-4 border-b pb-6 ${dark ? 'border-white/10' : 'border-line-strong'}`}>
        <div>
          <h1 className="font-serif text-3xl font-semibold sm:text-4xl">{CLINIC_CONFIG.brand.name}</h1>
          <p className={`mt-1 text-base ${dark ? 'text-ink-inverse/70' : 'text-ink-secondary'}`}>
            {snapshot?.doctorName ?? CLINIC_CONFIG.doctor.name} • {snapshot?.doctorCredentials ?? CLINIC_CONFIG.doctor.credentials}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
              docMeta.tone === 'success'
                ? 'bg-status-success-bg text-status-success'
                : docMeta.tone === 'warning'
                  ? 'bg-status-warning-bg text-status-warning'
                  : 'bg-status-danger-bg text-status-danger'
            }`}
          >
            {docMeta.label}
          </span>
          <div className="flex items-center gap-2 font-serif text-2xl font-semibold tabular-nums">
            <Clock className="h-5 w-5 text-warm" />
            {format(now, 'hh:mm:ss a')}
          </div>
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            aria-label="Toggle TV display theme"
            className={`rounded-full border p-2.5 ${dark ? 'border-white/15 hover:bg-white/10' : 'border-line-strong bg-surface hover:bg-subtle'}`}
          >
            {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => setSoundOn((v) => !v)}
            aria-label={soundOn ? 'Mute chime' : 'Enable chime'}
            className={`rounded-full border p-2.5 ${dark ? 'border-white/15 hover:bg-white/10' : 'border-line-strong bg-surface hover:bg-subtle'}`}
          >
            {soundOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <div className="my-10 grid gap-8 lg:grid-cols-12 lg:items-stretch">
        <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-[36px] bg-sidebar p-10 text-center text-ink-inverse shadow-elevated lg:col-span-7">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-warm/25 blur-3xl" />
          <span className="relative text-xs font-semibold uppercase tracking-[0.26em] text-ink-inverse/65">Now Consulting</span>
          <div className="relative mt-4 font-serif text-[7rem] sm:text-[9.5rem] font-semibold leading-none tabular-nums text-white">
            {current ? `#${current.tokenNo}` : '—'}
          </div>
          <div className="relative mt-4 text-2xl font-medium text-ink-inverse/90">
            {current ? current.displayName : 'Please wait for next call'}
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className={`text-xs font-semibold uppercase tracking-[0.2em] ${dark ? 'text-ink-inverse/60' : 'text-ink-muted'}`}>Next Tokens</div>
          {nextThree.length === 0 ? (
            <div className={`flex flex-1 items-center justify-center rounded-[28px] border border-dashed p-8 ${dark ? 'border-white/15 text-ink-inverse/60' : 'border-line-strong text-ink-muted'}`}>
              No patients waiting
            </div>
          ) : (
            nextThree.map((entry) => (
              <div
                key={entry.id}
                className={`flex items-center justify-between rounded-[26px] border px-7 py-6 shadow-card ${
                  dark ? 'border-white/10 bg-white/5' : 'border-line bg-surface'
                }`}
              >
                <div>
                  <div className="flex items-center gap-3">
                    <span className={`font-serif text-5xl font-semibold tabular-nums ${dark ? 'text-white' : 'text-primary'}`}>
                      #{entry.tokenNo}
                    </span>
                    {entry.priority && (
                      <span className="rounded-full bg-warm-soft px-3 py-1 text-xs font-semibold text-warm">Priority</span>
                    )}
                  </div>
                  <div className={`mt-1.5 text-base font-medium ${dark ? 'text-ink-inverse/80' : 'text-ink-secondary'}`}>
                    {entry.displayName}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className={`text-[11px] font-semibold uppercase tracking-wide ${dark ? 'text-ink-inverse/55' : 'text-ink-muted'}`}>Est. Wait</div>
                  <div className="font-serif text-3xl font-semibold text-warm">~{entry.estWaitMinutes}m</div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className={`flex flex-wrap items-center justify-between gap-2 border-t pt-5 text-sm ${dark ? 'border-white/10 text-ink-inverse/55' : 'border-line-strong text-ink-muted'}`}>
        <span className="font-serif italic">{CLINIC_CONFIG.brand.tagline}</span>
        <span>Live clinic board • refreshes automatically</span>
      </div>
    </div>
  );
};
