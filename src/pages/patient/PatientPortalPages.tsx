import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { Calendar, Clock, FileText, Printer, Receipt, ShieldAlert } from 'lucide-react';
import { formatMoney } from '@/config/clinic';
import { DOCTOR_STATUS_META, ENCOUNTER_STATUS_META } from '@/domain/queue';
import { formatSlotTime } from '@/domain/slots';
import { services } from '@/services';
import { BillPrintSheet, PrescriptionPrintSheet } from '@/components/common/PrintTemplates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, StatCard } from '@/components/ui/Card';
import { FormField, Input, Textarea } from '@/components/ui/FormControls';
import { Modal } from '@/components/ui/Overlays';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { notifyDataChanged, useAsyncData } from '@/hooks/useClinicData';
import type { Bill, Prescription } from '@/types/models';

function usePatientContext() {
  const { user } = useAuth();
  const patientId = user?.linkedPatientId ?? '';

  const { data, loading, error } = useAsyncData(
    async () => {
      const [patRes, encRes, rxRes, billRes, queueRes] = await Promise.all([
        patientId ? services.patients.getById(patientId) : Promise.resolve({ data: undefined }),
        services.encounters.list({ limit: 100 }),
        services.prescriptions.list({ limit: 100 }),
        services.billing.list({ limit: 100 }),
        services.clinic.getPublicQueue(),
      ]);
      return {
        patient: patRes.data,
        myEncounters: encRes.data,
        myPrescriptions: rxRes.data,
        myBills: billRes.data,
        publicQueue: queueRes.data,
      };
    },
    [patientId],
    { enabled: Boolean(user) }
  );

  const waitMap = new Map<string, number>();
  if (data?.publicQueue) {
    if (data.publicQueue.current) waitMap.set(data.publicQueue.current.id, 0);
    for (const e of data.publicQueue.nextThree) waitMap.set(e.id, e.estWaitMinutes);
  }

  return {
    loading,
    error,
    patient: data?.patient,
    myEncounters: data?.myEncounters ?? [],
    myPrescriptions: data?.myPrescriptions ?? [],
    myBills: data?.myBills ?? [],
    doctorStatus: data?.publicQueue.doctorStatus ?? 'on_time',
    waitMap,
  };
}

export const PatientDashboardPage: React.FC = () => {
  const { loading, patient, myEncounters, myPrescriptions, myBills, doctorStatus, waitMap } = usePatientContext();

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" />
        </div>
      </div>
    );
  }

  const activeVisit = myEncounters.find((e) =>
    ['booked', 'checked_in', 'waiting', 'in_consultation', 'sent_to_pharmacy', 'ready_to_bill'].includes(e.status)
  );
  const estWait = activeVisit ? (waitMap.get(activeVisit.id) ?? 0) : 0;
  const dueTotal = myBills.filter((b) => b.status !== 'voided').reduce((s, b) => s + b.balanceDue, 0);
  const docMeta = DOCTOR_STATUS_META[doctorStatus];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hello, ${patient?.name.split(' ')[0] ?? 'Patient'}`}
        subtitle={`UHID: ${patient?.uhid ?? '—'} • Track your visits, prescriptions, and live wait time.`}
        badge={<Badge tone={docMeta.tone}>Doctor: {docMeta.shortLabel}</Badge>}
        actions={
          <Link to="/book">
            <Button leftIcon={<Calendar className="h-4 w-4" />}>Book Appointment</Button>
          </Link>
        }
      />

      {activeVisit && (
        <Card className="border-primary/30 bg-primary-soft/40">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Badge tone="primary">Live Visit</Badge>
                <Badge tone={ENCOUNTER_STATUS_META[activeVisit.status].tone}>
                  {ENCOUNTER_STATUS_META[activeVisit.status].label}
                </Badge>
              </div>
              <h2 className="mt-2 font-serif text-xl font-semibold text-ink tabular-nums">
                Token #{activeVisit.tokenNo} • {formatSlotTime(activeVisit.slotTime)}
              </h2>
              <p className="mt-0.5 text-sm text-ink-secondary">{activeVisit.reason}</p>
            </div>
            <div className="rounded-card border border-line bg-surface px-5 py-3 text-center">
              <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">Estimated Wait</div>
              <div className="mt-0.5 font-serif text-2xl font-semibold text-primary tabular-nums">
                {activeVisit.status === 'in_consultation' ? 'Now' : estWait > 0 ? `~${estWait} min` : '—'}
              </div>
              <div className="text-[11px] text-ink-muted">{docMeta.label}</div>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Visits" value={myEncounters.length} icon={<Calendar className="h-4 w-4" />} />
        <StatCard label="Prescriptions" value={myPrescriptions.length} icon={<FileText className="h-4 w-4" />} tone="primary" />
        <StatCard label="Balance Due" value={formatMoney(dueTotal)} icon={<Receipt className="h-4 w-4" />} tone={dueTotal > 0 ? 'warm' : 'success'} />
        <StatCard
          label="Recorded Allergies"
          value={patient?.allergies.length ?? 0}
          hint={patient?.allergies.join(', ') || 'None recorded'}
          icon={<ShieldAlert className="h-4 w-4" />}
          tone={patient?.allergies.length ? 'danger' : 'success'}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-serif text-base font-semibold text-ink">Recent Visits</h2>
            <Link to="/patient/appointments" className="text-xs font-medium text-primary hover:underline">View all</Link>
          </div>
          {myEncounters.length === 0 ? (
            <EmptyState title="No visits yet" />
          ) : (
            <div className="divide-y divide-line">
              {myEncounters.slice(0, 4).map((enc) => (
                <div key={enc.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium text-ink truncate">{enc.reason}</div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      Token #{enc.tokenNo} • {enc.scheduledDate} • {formatSlotTime(enc.slotTime)}
                    </div>
                  </div>
                  <Badge tone={ENCOUNTER_STATUS_META[enc.status].tone}>
                    {ENCOUNTER_STATUS_META[enc.status].label}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-serif text-base font-semibold text-ink">Latest Prescriptions</h2>
            <Link to="/patient/prescriptions" className="text-xs font-medium text-primary hover:underline">View all</Link>
          </div>
          {myPrescriptions.length === 0 ? (
            <EmptyState title="No prescriptions yet" />
          ) : (
            <div className="divide-y divide-line">
              {myPrescriptions.slice(0, 4).map((rx) => (
                <div key={rx.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium text-ink truncate">{rx.diagnosis}</div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      {rx.items.length} medicines • {format(parseISO(rx.createdAt), 'dd MMM yyyy')}
                    </div>
                  </div>
                  <Badge tone={rx.status === 'dispensed' ? 'success' : 'info'}>{rx.status.replace('_', ' ')}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export const PatientAppointmentsPage: React.FC = () => {
  const { loading, myEncounters, waitMap } = usePatientContext();

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Appointments"
        subtitle="Real-time status and estimated waiting time linked to the clinic queue."
        actions={
          <Link to="/book">
            <Button leftIcon={<Calendar className="h-4 w-4" />}>Book New</Button>
          </Link>
        }
      />
      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : myEncounters.length === 0 ? (
        <EmptyState title="No appointments yet" description="Book your first consultation online." />
      ) : (
        <div className="space-y-3">
          {myEncounters.map((enc) => {
            const wait = waitMap.get(enc.id) ?? 0;
            return (
              <Card key={enc.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-serif text-base font-semibold text-ink tabular-nums">Token #{enc.tokenNo}</span>
                    <Badge tone={ENCOUNTER_STATUS_META[enc.status].tone}>{ENCOUNTER_STATUS_META[enc.status].label}</Badge>
                    {enc.priority && <Badge tone="warm">Priority</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-ink">{enc.reason}</p>
                  <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                    {enc.scheduledDate} at {formatSlotTime(enc.slotTime)}
                  </p>
                </div>
                {wait > 0 && (
                  <div className="inline-flex items-center gap-1.5 rounded-control bg-primary-soft px-3 py-2 text-xs font-semibold text-primary tabular-nums">
                    <Clock className="h-3.5 w-3.5" /> Est. wait: ~{wait} min
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const PatientPrescriptionsPage: React.FC = () => {
  const { loading, patient, myEncounters, myPrescriptions } = usePatientContext();
  const [selected, setSelected] = useState<Prescription | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader title="My Prescriptions" subtitle="View and print A4 clinic prescriptions anytime." />
      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : myPrescriptions.length === 0 ? (
        <EmptyState title="No prescriptions available" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {myPrescriptions.map((rx) => (
            <Card key={rx.id} className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={rx.status === 'dispensed' ? 'success' : 'primary'}>{rx.status.replace('_', ' ')}</Badge>
                  <span className="text-xs text-ink-muted tabular-nums">{format(parseISO(rx.createdAt), 'dd MMM yyyy')}</span>
                </div>
                <h3 className="mt-2 font-serif text-base font-semibold text-ink">{rx.diagnosis}</h3>
                <ul className="mt-2 space-y-1 text-xs text-ink-secondary">
                  {rx.items.map((item) => (
                    <li key={item.id}>• {item.medicineName} ({item.morning}-{item.afternoon}-{item.night}, {item.durationDays}d)</li>
                  ))}
                </ul>
              </div>
              <Button variant="outline" size="sm" onClick={() => setSelected(rx)} leftIcon={<Printer className="h-3.5 w-3.5" />}>
                View / Print A4
              </Button>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Prescription Preview"
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
            <Button onClick={() => window.print()} leftIcon={<Printer className="h-4 w-4" />}>Print A4</Button>
          </>
        }
      >
        {selected && (
          <PrescriptionPrintSheet
            prescription={selected}
            patient={patient}
            encounter={myEncounters.find((e) => e.id === selected.encounterId)}
          />
        )}
      </Modal>
    </div>
  );
};

export const PatientBillsPage: React.FC = () => {
  const { loading, patient, myBills } = usePatientContext();
  const [selected, setSelected] = useState<Bill | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader title="My Bills & Receipts" subtitle="Itemized consultation and pharmacy invoices." />
      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : myBills.length === 0 ? (
        <EmptyState title="No bills yet" />
      ) : (
        <div className="space-y-3">
          {myBills.map((bill) => (
            <Card key={bill.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-ink tabular-nums">{bill.invoiceNo}</span>
                  <Badge tone={bill.status === 'paid' ? 'success' : bill.status === 'voided' ? 'danger' : 'warning'}>
                    {bill.status}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-ink-muted tabular-nums">
                  {format(parseISO(bill.createdAt), 'dd MMM yyyy, hh:mm a')} • {bill.items.length} line items
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right tabular-nums">
                  <div className="font-serif text-base font-semibold text-ink">{formatMoney(bill.grandTotal)}</div>
                  {bill.balanceDue > 0 && bill.status !== 'voided' && (
                    <div className="text-[11px] font-medium text-warm">Due: {formatMoney(bill.balanceDue)}</div>
                  )}
                </div>
                <Button size="sm" variant="outline" onClick={() => setSelected(bill)} leftIcon={<Printer className="h-3.5 w-3.5" />}>
                  Receipt
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Invoice Receipt"
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
            <Button onClick={() => window.print()} leftIcon={<Printer className="h-4 w-4" />}>Print Receipt</Button>
          </>
        }
      >
        {selected && <BillPrintSheet bill={selected} patient={patient} />}
      </Modal>
    </div>
  );
};

export const PatientProfilePage: React.FC = () => {
  const { loading, patient } = usePatientContext();
  const toast = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [allergies, setAllergies] = useState('');
  const [chronic, setChronic] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!patient) return;
    setName(patient.name);
    setPhone(patient.phone);
    setEmail(patient.email ?? '');
    setAllergies(patient.allergies.join(', '));
    setChronic(patient.chronicConditions.join(', '));
    setAddress(patient.address ?? '');
  }, [patient]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return;
    setSaving(true);
    try {
      await services.patients.update(patient.id, {
        name,
        phone,
        email,
        allergies: allergies.split(',').map((s) => s.trim()).filter(Boolean),
        chronicConditions: chronic.split(',').map((s) => s.trim()).filter(Boolean),
        address,
      });
      notifyDataChanged();
      toast.success('Profile updated', 'Allergy flags are immediately visible to the doctor.');
    } catch (err) {
      toast.error('Save failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Skeleton className="h-64 w-full max-w-2xl" />;

  return (
    <div className="space-y-6">
      <PageHeader title="Profile & Allergies" subtitle="Keep your allergy list updated so drug safety alerts stay accurate." />
      <Card className="max-w-2xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Full Name" required><Input value={name} onChange={(e) => setName(e.target.value)} /></FormField>
            <FormField label="Phone" required><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></FormField>
          </div>
          <FormField label="Email"><Input value={email} onChange={(e) => setEmail(e.target.value)} /></FormField>
          <FormField label="Drug / Food Allergies" hint="Comma-separated (e.g. Penicillin, Ibuprofen). Triggers alerts inside consultation.">
            <Input value={allergies} onChange={(e) => setAllergies(e.target.value)} />
          </FormField>
          <FormField label="Chronic Conditions" hint="Comma-separated (e.g. Mild Asthma, Hypertension).">
            <Input value={chronic} onChange={(e) => setChronic(e.target.value)} />
          </FormField>
          <FormField label="Address"><Textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} /></FormField>
          <Button type="submit" loading={saving}>Save Changes</Button>
        </form>
      </Card>
    </div>
  );
};
