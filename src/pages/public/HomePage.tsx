import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Clock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { CLINIC_CONFIG, formatMoney } from '@/config/clinic';
import { DOCTOR_STATUS_META } from '@/domain/queue';
import { services } from '@/services';
import { ClinicImage } from '@/components/common/ClinicImage';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAsyncData } from '@/hooks/useClinicData';

export const HomePage: React.FC = () => {
  const { data: queueRes } = useAsyncData(
    () => services.clinic.getPublicQueue(),
    [],
    { pollIntervalMs: 15000 }
  );
  const snapshot = queueRes?.data;
  const current = snapshot?.current ?? null;
  const waitingCount = snapshot?.waitingCount ?? 0;
  const docMeta = DOCTOR_STATUS_META[snapshot?.doctorStatus ?? 'on_time'];

  return (
    <div>
      <section className="mx-auto max-w-content px-4 pb-14 pt-8 sm:px-6 lg:pt-14">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-surface px-3.5 py-1.5 text-xs font-semibold text-primary shadow-card">
              <Sparkles className="h-3.5 w-3.5 text-warm" />
              {CLINIC_CONFIG.brand.wordmarkSubtitle}
            </div>
            <h1 className="font-serif text-5xl font-semibold leading-[1.06] tracking-tight text-ink sm:text-6xl lg:text-[4.25rem]">
              Calm medicine, <br />
              <span className="italic font-normal text-primary">thoughtfully</span> close to home.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-ink-secondary sm:text-lg">
              Unhurried outpatient care with <strong className="font-semibold text-ink">{CLINIC_CONFIG.doctor.name}</strong>,
              real-time queue transparency, and a batch-verified in-house pharmacy — without the hospital chaos.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/book">
                <Button variant="warm" size="lg" leftIcon={<Calendar className="h-4 w-4" />}>
                  Reserve a Visit
                </Button>
              </Link>
              <Link to="/queue-display">
                <Button size="lg" variant="outline" rightIcon={<ArrowRight className="h-4 w-4" />}>
                  Watch Live Queue
                </Button>
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-medium text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-primary" /> Same-day walk-ins open
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-primary" /> FEFO expiry-safe pharmacy
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative rounded-[28px] bg-sidebar p-6 sm:p-7 text-ink-inverse shadow-elevated overflow-hidden">
              <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-warm/20 blur-2xl" />
              <div className="relative space-y-6">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-inverse/60">
                    Clinic Pulse • Live
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-ink-inverse">
                    <Activity className="h-3 w-3 text-emerald-300" /> {docMeta.shortLabel}
                  </span>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                  <div className="text-xs uppercase tracking-[0.12em] text-ink-inverse/60">Currently Consulting</div>
                  <div className="mt-2 flex items-baseline justify-between gap-3">
                    <span className="font-serif text-6xl font-semibold leading-none tabular-nums text-white">
                      {current ? `#${current.tokenNo}` : 'Open'}
                    </span>
                    <div className="text-right text-xs text-ink-inverse/75 tabular-nums">
                      <div className="font-semibold text-white">{waitingCount} in queue</div>
                      <div>~{CLINIC_CONFIG.timings.avgMinutesPerPatient} min / visit</div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5">
                    <div className="text-ink-inverse/55">New Visit</div>
                    <div className="mt-1 font-serif text-xl font-semibold tabular-nums text-white">
                      {formatMoney(CLINIC_CONFIG.fees.newConsultation)}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5">
                    <div className="text-ink-inverse/55">Follow-up (7d)</div>
                    <div className="mt-1 font-serif text-xl font-semibold tabular-nums text-white">
                      {formatMoney(CLINIC_CONFIG.fees.followUp)}
                    </div>
                  </div>
                </div>

                <Link
                  to="/book"
                  className="flex items-center justify-between rounded-full bg-warm px-5 py-3 text-sm font-semibold text-white hover:bg-warm-hover transition-colors"
                >
                  <span>Pick your slot now</span>
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-content px-4 py-12 sm:px-6">
        <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between border-b border-line pb-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-warm">Care Menu</p>
            <h2 className="mt-1 font-serif text-3xl font-semibold text-ink sm:text-4xl">
              Thoughtful outpatient care
            </h2>
          </div>
          <Link to="/services" className="text-sm font-semibold text-primary hover:underline">
            Explore all services →
          </Link>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CLINIC_CONFIG.services.map((svc, idx) => (
            <Card key={svc.id} className="group flex flex-col justify-between gap-5 hover:-translate-y-0.5 hover:border-line-strong transition-all">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-serif text-2xl italic text-warm/80 tabular-nums">0{idx + 1}</span>
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-primary-soft text-primary group-hover:bg-primary group-hover:text-white transition-colors">
                    <Stethoscope className="h-4 w-4" />
                  </span>
                </div>
                <h3 className="mt-4 font-serif text-xl font-semibold text-ink">{svc.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{svc.description}</p>
              </div>
              <div className="ticket-divider flex items-center justify-between pt-3 text-xs tabular-nums">
                <span className="text-ink-muted">{svc.duration}</span>
                <span className="font-semibold text-ink">{svc.fee > 0 ? formatMoney(svc.fee) : 'MRP basis'}</span>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-content px-4 py-12 sm:px-6">
        <div className="grid gap-8 rounded-[28px] border border-line bg-surface p-6 shadow-card sm:p-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-4">
            <div className="overflow-hidden rounded-[22px] border border-line">
              <ClinicImage
                src={CLINIC_CONFIG.images.doctorPortrait}
                alt={CLINIC_CONFIG.doctor.name}
                fallbackKind="doctor"
                className="aspect-[4/5] w-full"
              />
            </div>
          </div>
          <div className="lg:col-span-8 space-y-5">
            <Badge tone="warm">Lead Physician</Badge>
            <h2 className="font-serif text-3xl font-semibold text-ink sm:text-4xl">{CLINIC_CONFIG.doctor.name}</h2>
            <p className="text-sm font-semibold text-primary">
              {CLINIC_CONFIG.doctor.credentials} • Reg: {CLINIC_CONFIG.doctor.registrationNo}
            </p>
            <p className="text-base leading-relaxed text-ink-secondary">{CLINIC_CONFIG.doctor.bio}</p>
            <div className="grid gap-3 pt-2 sm:grid-cols-3">
              {CLINIC_CONFIG.timings.schedule.map((s) => (
                <div key={s.day} className="rounded-2xl bg-canvas p-4 border border-line/70">
                  <div className="text-xs font-semibold text-ink">{s.day}</div>
                  <div className="mt-1 text-xs text-ink-secondary tabular-nums">{s.morning}</div>
                  <div className="text-xs text-ink-muted tabular-nums">{s.evening}</div>
                </div>
              ))}
            </div>
            <div className="inline-flex items-center gap-2 text-xs text-ink-secondary">
              <MapPin className="h-4 w-4 text-warm" />
              {CLINIC_CONFIG.contact.addressLine1}, {CLINIC_CONFIG.contact.addressLine2}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
