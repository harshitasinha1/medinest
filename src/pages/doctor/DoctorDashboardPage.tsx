import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { AlertTriangle, ArrowRight, ArrowUpRight, Clock, ShieldAlert, Sparkles } from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { computeInventoryAlerts } from '@/domain/fefo';
import { DOCTOR_STATUS_META, ENCOUNTER_STATUS_META, estimateWaitMinutes, sortQueueEncounters } from '@/domain/queue';
import { formatSlotTime } from '@/domain/slots';
import { services } from '@/services';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader, Skeleton } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { notifyDataChanged, useAsyncData } from '@/hooks/useClinicData';
import type { DoctorLiveStatus, Encounter } from '@/types/models';

const WEEKLY_DATA = [
  { day: 'Mon', visits: 18 },
  { day: 'Tue', visits: 22 },
  { day: 'Wed', visits: 16 },
  { day: 'Thu', visits: 25 },
  { day: 'Fri', visits: 21 },
  { day: 'Sat', visits: 14 },
];

export const DoctorDashboardPage: React.FC = () => {
  const { actor } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const today = format(new Date(), 'yyyy-MM-dd');

  const { data, loading } = useAsyncData(async () => {
    const [encRes, patRes, medRes, batchRes, statusRes, settingsRes] = await Promise.all([
      services.encounters.list({ date: today, limit: 100 }),
      services.patients.list({ limit: 200 }),
      services.inventory.listMedicines({ limit: 200 }),
      services.inventory.listBatches(),
      services.clinic.getDoctorStatus(),
      services.clinic.getSettings(),
    ]);
    return {
      encounters: encRes.data,
      patients: patRes.data,
      medicines: medRes.data,
      batches: batchRes.data,
      doctorStatus: statusRes.data,
      settings: settingsRes.data,
    };
  }, [today]);

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-72" />
        <div className="grid gap-6 lg:grid-cols-12">
          <Skeleton className="h-72 lg:col-span-7" />
          <Skeleton className="h-72 lg:col-span-5" />
        </div>
      </div>
    );
  }

  const todayList = sortQueueEncounters(data.encounters);
  const activeQueue = todayList.filter((e) =>
    ['in_consultation', 'waiting', 'checked_in', 'booked'].includes(e.status)
  );
  const spotlight = activeQueue[0];
  const nextTickets = activeQueue.slice(1, 6);
  const completedCount = todayList.filter((e) =>
    ['sent_to_pharmacy', 'ready_to_bill', 'completed'].includes(e.status)
  ).length;
  const alerts = computeInventoryAlerts(
    data.medicines,
    data.batches,
    data.settings.expiryUrgentDays,
    data.settings.expiryWarningDays
  );
  const patientMap = new Map(data.patients.map((p) => [p.id, p]));
  const spotlightPatient = spotlight ? patientMap.get(spotlight.patientId) : undefined;

  const setDocStatus = async (status: DoctorLiveStatus) => {
    if (!actor) return;
    await services.clinic.setDoctorStatus(status, actor);
    notifyDataChanged();
    toast.info('Queue status updated', `Now broadcasting: ${DOCTOR_STATUS_META[status].label}`);
  };

  const openConsultation = async (enc: Encounter) => {
    if (!actor) return;
    try {
      if (['booked', 'checked_in', 'waiting'].includes(enc.status)) {
        await services.encounters.transition(enc.id, 'in_consultation', actor, 'Started from overview');
        notifyDataChanged();
      }
      navigate(`/doctor/consultation/${enc.id}`);
    } catch (err) {
      toast.error('Cannot start consultation', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-7">
      <PageHeader
        title="Good morning, Doctor"
        subtitle={`${format(new Date(), 'EEEE, dd MMMM yyyy')} — ${activeQueue.length} waiting, ${completedCount} completed today.`}
        badge={<Badge tone={DOCTOR_STATUS_META[data.doctorStatus].tone}>{DOCTOR_STATUS_META[data.doctorStatus].label}</Badge>}
        actions={
          <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-line bg-surface p-1 shadow-card">
            {(['on_time', 'delayed_15', 'delayed_30', 'paused'] as DoctorLiveStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setDocStatus(st)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
                  data.doctorStatus === st ? 'bg-primary text-ink-inverse shadow-sm' : 'text-ink-secondary hover:bg-subtle/70'
                }`}
              >
                {DOCTOR_STATUS_META[st].shortLabel}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {spotlight && spotlightPatient ? (
            <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-[26px] bg-sidebar p-6 sm:p-8 text-ink-inverse shadow-elevated">
              <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-warm/20 blur-2xl" />
              <div className="relative space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-inverse">
                    <Sparkles className="h-3 w-3 text-warm" />
                    {spotlight.status === 'in_consultation' ? 'In Consultation Now' : 'Up Next in Queue'}
                  </span>
                  <span className="font-serif text-sm italic text-ink-inverse/75 tabular-nums">
                    Slot {formatSlotTime(spotlight.slotTime)}
                  </span>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="font-serif text-6xl font-semibold leading-none tabular-nums text-white">
                      #{spotlight.tokenNo}
                    </div>
                    <h2 className="mt-3 font-serif text-2xl font-semibold text-white">{spotlightPatient.name}</h2>
                    <p className="mt-1 text-sm text-ink-inverse/75">{spotlight.reason}</p>
                  </div>
                  {spotlightPatient.allergies.length > 0 && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/25 px-3.5 py-1.5 text-xs font-semibold text-rose-100 border border-rose-300/30">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Allergy: {spotlightPatient.allergies.join(', ')}
                    </div>
                  )}
                </div>
              </div>

              <div className="relative mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
                <div className="flex gap-6 text-xs tabular-nums">
                  <div>
                    <div className="text-ink-inverse/55">UHID</div>
                    <div className="font-semibold text-white">{spotlightPatient.uhid}</div>
                  </div>
                  <div>
                    <div className="text-ink-inverse/55">BP</div>
                    <div className="font-semibold text-white">
                      {spotlight.vitals?.bpSystolic ? `${spotlight.vitals.bpSystolic}/${spotlight.vitals.bpDiastolic}` : 'Pending'}
                    </div>
                  </div>
                  <div>
                    <div className="text-ink-inverse/55">Temp</div>
                    <div className="font-semibold text-white">
                      {spotlight.vitals?.tempF ? `${spotlight.vitals.tempF}°F` : '—'}
                    </div>
                  </div>
                </div>
                <Button
                  variant="warm"
                  size="lg"
                  onClick={() => openConsultation(spotlight)}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  {spotlight.status === 'in_consultation' ? 'Resume Consultation' : 'Call In & Consult'}
                </Button>
              </div>
            </div>
          ) : (
            <Card className="flex h-full flex-col items-center justify-center p-10 text-center">
              <h2 className="font-serif text-2xl font-semibold text-ink">Queue is all clear</h2>
              <p className="mt-1 text-sm text-ink-secondary">No patients waiting right now.</p>
            </Card>
          )}
        </div>

        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-[20px] border border-line bg-surface p-4 shadow-card">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Total</div>
              <div className="mt-2 font-serif text-3xl font-semibold text-ink tabular-nums">{todayList.length}</div>
            </div>
            <div className="rounded-[20px] border border-line bg-warm-soft p-4">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm">Waiting</div>
              <div className="mt-2 font-serif text-3xl font-semibold text-warm tabular-nums">{activeQueue.length}</div>
            </div>
            <div className="rounded-[20px] border border-line bg-primary-soft p-4">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">Done</div>
              <div className="mt-2 font-serif text-3xl font-semibold text-primary tabular-nums">{completedCount}</div>
            </div>
          </div>

          <Card className="flex-1 flex flex-col justify-between">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-serif text-base font-semibold text-ink">Weekly Flow</h2>
              <span className="text-[11px] font-medium text-ink-muted tabular-nums">116 visits</span>
            </div>
            <div className="h-36 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={WEEKLY_DATA}>
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#768482' }} axisLine={false} tickLine={false} />
                  <YAxis hide />
                  <Tooltip />
                  <Area type="monotone" dataKey="visits" stroke="#C96E4B" strokeWidth={2.5} fill="#FAECE5" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold text-ink">Waiting Line</h2>
            <Link to="/doctor/queue" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              Full queue &amp; walk-ins <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {nextTickets.map((enc) => {
              const p = patientMap.get(enc.patientId);
              const wait = estimateWaitMinutes(enc, todayList, data.doctorStatus, data.settings.avgMinutesPerPatient);
              return (
                <div
                  key={enc.id}
                  onClick={() => openConsultation(enc)}
                  className="ticket-surface group cursor-pointer p-4 hover:-translate-y-0.5 hover:border-line-strong transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-serif text-2xl font-semibold text-primary tabular-nums">#{enc.tokenNo}</span>
                      <div>
                        <div className="text-sm font-semibold text-ink leading-tight">{p?.name}</div>
                        <div className="text-[11px] text-ink-muted tabular-nums">{formatSlotTime(enc.slotTime)}</div>
                      </div>
                    </div>
                    <Badge tone={enc.priority ? 'warm' : ENCOUNTER_STATUS_META[enc.status].tone}>
                      {enc.priority ? 'Priority' : ENCOUNTER_STATUS_META[enc.status].label}
                    </Badge>
                  </div>
                  <p className="mt-2.5 text-xs text-ink-secondary line-clamp-1">{enc.reason}</p>
                  <div className="ticket-divider mt-3 flex items-center justify-between pt-2.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-ink-muted tabular-nums">
                      <Clock className="h-3 w-3" /> ~{wait}m wait
                    </span>
                    <span className="font-semibold text-primary group-hover:underline">Start →</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold text-ink">Stock Watchlist</h2>
            <AlertTriangle className="h-4 w-4 text-warm" />
          </div>
          <Card className="space-y-2.5 p-4">
            {alerts.expired.slice(0, 2).map((a) => (
              <div key={a.batch.id} className="flex items-center justify-between rounded-2xl bg-status-danger-bg px-3.5 py-2.5 text-xs text-status-danger">
                <span className="truncate font-semibold">{a.medicine?.name}</span>
                <span className="shrink-0 font-bold">Expired</span>
              </div>
            ))}
            {alerts.lowStock.slice(0, 4).map((a) => (
              <div key={a.medicine.id} className="flex items-center justify-between rounded-2xl bg-canvas px-3.5 py-2.5 text-xs">
                <span className="truncate font-medium text-ink">{a.medicine.name}</span>
                <Badge tone="warm" className="tabular-nums">{a.availableStock} left</Badge>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </div>
  );
};
