import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { ArrowRight, Plus, UserCheck, UserX } from 'lucide-react';
import { DOCTOR_STATUS_META, ENCOUNTER_STATUS_META, estimateWaitMinutes, sortQueueEncounters } from '@/domain/queue';
import { formatSlotTime } from '@/domain/slots';
import { services } from '@/services';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormField, Input, Select } from '@/components/ui/FormControls';
import { Modal } from '@/components/ui/Overlays';
import { PageHeader, Skeleton, Tabs } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { notifyDataChanged, useAsyncData } from '@/hooks/useClinicData';
import type { DoctorLiveStatus, Encounter } from '@/types/models';

export const DoctorQueuePage: React.FC = () => {
  const { actor } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const today = format(new Date(), 'yyyy-MM-dd');

  const [tab, setTab] = useState('active');
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [wiName, setWiName] = useState('');
  const [wiPhone, setWiPhone] = useState('');
  const [wiReason, setWiReason] = useState('');
  const [wiPriority, setWiPriority] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const { data, loading } = useAsyncData(async () => {
    const [encRes, patRes, statusRes, settingsRes] = await Promise.all([
      services.encounters.list({ date: today, limit: 100 }),
      services.patients.list({ limit: 200 }),
      services.clinic.getDoctorStatus(),
      services.clinic.getSettings(),
    ]);
    return {
      encounters: encRes.data,
      patients: patRes.data,
      doctorStatus: statusRes.data,
      avgMin: settingsRes.data.avgMinutesPerPatient,
    };
  }, [today]);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const allToday = sortQueueEncounters(data.encounters);
  const patientMap = new Map(data.patients.map((p) => [p.id, p]));

  const filtered = allToday.filter((e) => {
    if (tab === 'active') return ['in_consultation', 'waiting', 'checked_in', 'booked'].includes(e.status);
    if (tab === 'pharmacy') return ['sent_to_pharmacy', 'ready_to_bill'].includes(e.status);
    if (tab === 'done') return ['completed', 'no_show', 'cancelled'].includes(e.status);
    return true;
  });

  const handleTransition = async (enc: Encounter, to: Encounter['status']) => {
    if (!actor) return;
    try {
      await services.encounters.transition(enc.id, to, actor);
      notifyDataChanged();
      toast.success(`Token #${enc.tokenNo} updated`, `Status → ${ENCOUNTER_STATUS_META[to].label}`);
      if (to === 'in_consultation') navigate(`/doctor/consultation/${enc.id}`);
    } catch (err) {
      toast.error('Transition failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleStatusChange = async (st: DoctorLiveStatus) => {
    if (!actor) return;
    await services.clinic.setDoctorStatus(st, actor);
    notifyDataChanged();
  };

  const handleAddWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !wiReason.trim()) return;
    setSubmitting(true);
    try {
      const res = await services.encounters.createWalkIn(
        { patientName: wiName || 'Walk-in Patient', phone: wiPhone, reason: wiReason, priority: wiPriority },
        actor
      );
      notifyDataChanged();
      toast.success(`Walk-in added`, `Token #${res.data.tokenNo} is now waiting.`);
      setWalkInOpen(false);
      setWiName('');
      setWiPhone('');
      setWiReason('');
      setWiPriority(false);
    } catch (err) {
      toast.error('Could not add walk-in', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Today's Queue"
        subtitle="Check in patients, add walk-ins, flag priorities, and start consultations in one click."
        badge={<Badge tone={DOCTOR_STATUS_META[data.doctorStatus].tone}>{DOCTOR_STATUS_META[data.doctorStatus].label}</Badge>}
        actions={
          <>
            <Select
              aria-label="Doctor live status"
              className="w-40"
              value={data.doctorStatus}
              onChange={(e) => void handleStatusChange(e.target.value as DoctorLiveStatus)}
              options={[
                { value: 'on_time', label: 'On Time' },
                { value: 'delayed_15', label: 'Running +15 min' },
                { value: 'delayed_30', label: 'Running +30 min' },
                { value: 'paused', label: 'Paused / Break' },
              ]}
            />
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setWalkInOpen(true)}>
              Add Walk-in
            </Button>
          </>
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'active', label: 'Active Queue', count: allToday.filter((e) => ['in_consultation', 'waiting', 'checked_in', 'booked'].includes(e.status)).length },
          { id: 'pharmacy', label: 'At Pharmacy / Billing', count: allToday.filter((e) => ['sent_to_pharmacy', 'ready_to_bill'].includes(e.status)).length },
          { id: 'done', label: 'Completed / Closed', count: allToday.filter((e) => ['completed', 'no_show', 'cancelled'].includes(e.status)).length },
        ]}
      />

      <div className="space-y-3">
        {filtered.map((enc) => {
          const patient = patientMap.get(enc.patientId);
          const wait = estimateWaitMinutes(enc, allToday, data.doctorStatus, data.avgMin);
          return (
            <Card key={enc.id} className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4 min-w-0">
                <div className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-control font-serif font-bold tabular-nums ${enc.status === 'in_consultation' ? 'bg-primary text-white' : enc.priority ? 'bg-warm-soft text-warm' : 'bg-subtle text-ink'}`}>
                  <span className="text-[10px] font-medium uppercase leading-none opacity-75">Tkn</span>
                  <span className="text-lg leading-tight">{enc.tokenNo}</span>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-serif font-semibold text-ink">{patient?.name ?? 'Unknown'}</span>
                    <Badge tone={ENCOUNTER_STATUS_META[enc.status].tone}>{ENCOUNTER_STATUS_META[enc.status].label}</Badge>
                    {enc.priority && <Badge tone="warm">Priority</Badge>}
                    {enc.visitType === 'walk_in' && <Badge tone="neutral">Walk-in</Badge>}
                  </div>
                  <p className="mt-0.5 text-sm text-ink-secondary">{enc.reason}</p>
                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-ink-muted tabular-nums">
                    <span>{patient?.uhid}</span>
                    <span>Slot: {formatSlotTime(enc.slotTime)}</span>
                    {wait > 0 && <span className="text-primary font-medium">Est. wait ~{wait}m</span>}
                    {patient?.allergies.length ? (
                      <span className="text-status-danger font-medium">Allergy: {patient.allergies.join(', ')}</span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {enc.status === 'booked' && (
                  <Button size="sm" variant="outline" leftIcon={<UserCheck className="h-3.5 w-3.5" />} onClick={() => handleTransition(enc, 'checked_in')}>
                    Check In
                  </Button>
                )}
                {['booked', 'checked_in', 'waiting', 'in_consultation'].includes(enc.status) && (
                  <Button
                    size="sm"
                    rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                    onClick={() =>
                      enc.status === 'in_consultation'
                        ? navigate(`/doctor/consultation/${enc.id}`)
                        : handleTransition(enc, 'in_consultation')
                    }
                  >
                    {enc.status === 'in_consultation' ? 'Open Consultation' : 'Start Consultation'}
                  </Button>
                )}
                {['booked', 'checked_in', 'waiting'].includes(enc.status) && (
                  <Button size="sm" variant="ghost" leftIcon={<UserX className="h-3.5 w-3.5" />} onClick={() => handleTransition(enc, 'no_show')}>
                    No Show
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <Modal open={walkInOpen} onClose={() => setWalkInOpen(false)} title="Add Walk-in Token" size="sm">
        <form onSubmit={handleAddWalkIn} className="space-y-4">
          <FormField label="Patient Name" required>
            <Input value={wiName} onChange={(e) => setWiName(e.target.value)} placeholder="e.g. Suresh Kulkarni" required />
          </FormField>
          <FormField label="Phone">
            <Input value={wiPhone} onChange={(e) => setWiPhone(e.target.value)} placeholder="+91 98XXX XXXXX" />
          </FormField>
          <FormField label="Chief Complaint / Reason" required>
            <Input value={wiReason} onChange={(e) => setWiReason(e.target.value)} placeholder="e.g. Acute dizziness" required />
          </FormField>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={wiPriority} onChange={(e) => setWiPriority(e.target.checked)} className="h-4 w-4 accent-warm" />
            Flag as Priority / Emergency token
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setWalkInOpen(false)}>Cancel</Button>
            <Button type="submit" loading={submitting}>Issue Token</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
