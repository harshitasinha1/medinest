import React, { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { AlertTriangle, CalendarDays, Download, IndianRupee, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney } from '@/config/clinic';
import { exportToCsv } from '@/domain/csv';
import { computeInventoryAlerts } from '@/domain/fefo';
import { ENCOUNTER_STATUS_META } from '@/domain/queue';
import { formatSlotTime } from '@/domain/slots';
import { services } from '@/services';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, StatCard } from '@/components/ui/Card';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { FormField, Input, Select } from '@/components/ui/FormControls';
import { Modal } from '@/components/ui/Overlays';
import { PageHeader, SearchBar, Skeleton } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';
import { notifyDataChanged, useAsyncData } from '@/hooks/useClinicData';
import type { AuditLogEntry, ClinicRuntimeSettings, Encounter, Patient, UserAccount } from '@/types/models';

export const AdminOverviewPage: React.FC = () => {
  const { data, loading } = useAsyncData(async () => {
    const [patRes, encRes, billRes, medRes, batchRes, audRes, cfgRes] = await Promise.all([
      services.patients.list({ limit: 200 }),
      services.encounters.list({ limit: 200 }),
      services.billing.list({ limit: 200 }),
      services.inventory.listMedicines({ limit: 200 }),
      services.inventory.listBatches(),
      services.audit.list({ limit: 6 }),
      services.clinic.getSettings(),
    ]);
    return {
      patients: patRes.data,
      encounters: encRes.data,
      bills: billRes.data,
      medicines: medRes.data,
      batches: batchRes.data,
      auditLogs: audRes.data,
      settings: cfgRes.data,
    };
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" />
        </div>
      </div>
    );
  }

  const alerts = computeInventoryAlerts(data.medicines, data.batches, data.settings.expiryUrgentDays, data.settings.expiryWarningDays);
  const revenueCollected = data.bills.filter((b) => b.status !== 'voided').reduce((s, b) => s + b.amountPaid, 0);
  const revenuePending = data.bills.filter((b) => b.status !== 'voided').reduce((s, b) => s + b.balanceDue, 0);

  const revenueChart = [
    { label: 'Mon', amount: 8400 },
    { label: 'Tue', amount: 11200 },
    { label: 'Wed', amount: 7600 },
    { label: 'Thu', amount: 13800 },
    { label: 'Fri', amount: 10900 },
    { label: 'Sat', amount: 6800 },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Admin Overview" subtitle="Operational health across appointments, pharmacy alerts, revenue, and audit accountability." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Registered Patients" value={data.patients.length} icon={<Users className="h-4 w-4" />} />
        <StatCard label="Total Visits" value={data.encounters.length} icon={<CalendarDays className="h-4 w-4" />} tone="primary" />
        <StatCard label="Revenue Collected" value={formatMoney(revenueCollected)} hint={`${formatMoney(revenuePending)} pending`} icon={<IndianRupee className="h-4 w-4" />} tone="success" />
        <StatCard label="Inventory Alerts" value={alerts.expired.length + alerts.expiring30.length + alerts.lowStock.length} icon={<AlertTriangle className="h-4 w-4" />} tone="warm" />
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <h2 className="font-serif text-base font-semibold text-ink mb-4">Weekly Revenue Snapshot</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueChart}>
                <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="amount" fill="#165B5B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="lg:col-span-5">
          <h2 className="font-serif text-base font-semibold text-ink mb-3">Latest Audit Events</h2>
          <div className="space-y-2.5 text-xs">
            {data.auditLogs.map((log) => (
              <div key={log.id} className="rounded-control bg-canvas px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{log.action}</span>
                  <span className="text-[10px] text-ink-muted tabular-nums">{format(parseISO(log.createdAt), 'HH:mm')}</span>
                </div>
                <p className="mt-0.5 text-ink-secondary">{log.summary}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};

export const AdminPatientsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const { data, loading } = useAsyncData(() => services.patients.list({ limit: 200 }), []);
  const patients = data?.data ?? [];

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? patients.filter((p) => p.name.toLowerCase().includes(q) || p.uhid.toLowerCase().includes(q)) : patients;
  }, [patients, search]);

  const columns: ColumnDef<Patient>[] = [
    { key: 'uhid', header: 'UHID', sortValue: (r) => r.uhid, render: (r) => <span className="font-mono text-xs">{r.uhid}</span> },
    { key: 'name', header: 'Name', sortValue: (r) => r.name, render: (r) => <span className="font-medium text-ink">{r.name}</span> },
    { key: 'phone', header: 'Phone', render: (r) => <span className="text-xs tabular-nums">{r.phone}</span> },
    { key: 'gender', header: 'Gender', render: (r) => <span className="capitalize text-xs">{r.gender}</span> },
    { key: 'allergies', header: 'Allergies', render: (r) => r.allergies.length ? r.allergies.map((a) => <Badge key={a} tone="danger" className="mr-1">{a}</Badge>) : <span className="text-xs text-ink-muted">None</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Patients Directory"
        subtitle="Manage registered clinic patients and export reports."
        actions={
          <Button variant="outline" leftIcon={<Download className="h-4 w-4" />} onClick={() => exportToCsv('medinest-patients', rows.map((p) => ({ UHID: p.uhid, Name: p.name, Phone: p.phone, Gender: p.gender, DOB: p.dob, Allergies: p.allergies.join('; ') })))}>
            Export CSV
          </Button>
        }
      />
      <DataTable rows={rows} loading={loading} columns={columns} rowKey={(r) => r.id} toolbar={<SearchBar value={search} onChange={setSearch} placeholder="Search patients..." className="max-w-sm" />} />
    </div>
  );
};

export const AdminAppointmentsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const { data, loading } = useAsyncData(async () => {
    const [encRes, patRes] = await Promise.all([
      services.encounters.list({ limit: 200 }),
      services.patients.list({ limit: 200 }),
    ]);
    return { encounters: encRes.data, patients: patRes.data };
  }, []);

  const encounters = data?.encounters ?? [];
  const patientMap = useMemo(() => new Map((data?.patients ?? []).map((p) => [p.id, p])), [data?.patients]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? encounters.filter((e) => (patientMap.get(e.patientId)?.name ?? '').toLowerCase().includes(q) || String(e.tokenNo).includes(q)) : encounters;
  }, [encounters, patientMap, search]);

  const columns: ColumnDef<Encounter>[] = [
    { key: 'token', header: 'Token', sortValue: (r) => r.tokenNo, render: (r) => <span className="font-bold tabular-nums">#{r.tokenNo}</span> },
    { key: 'patient', header: 'Patient', render: (r) => <span className="font-medium text-ink">{patientMap.get(r.patientId)?.name ?? 'Patient'}</span> },
    { key: 'date', header: 'Schedule', sortValue: (r) => r.scheduledDate, render: (r) => <span className="text-xs tabular-nums">{r.scheduledDate} • {formatSlotTime(r.slotTime)}</span> },
    { key: 'type', header: 'Type', render: (r) => <Badge tone={r.priority ? 'warm' : 'neutral'}>{r.visitType.replace('_', ' ')}</Badge> },
    { key: 'status', header: 'Status', render: (r) => <Badge tone={ENCOUNTER_STATUS_META[r.status].tone}>{ENCOUNTER_STATUS_META[r.status].label}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Appointments & Encounters"
        subtitle="Full visit history across all states."
        actions={
          <Button variant="outline" leftIcon={<Download className="h-4 w-4" />} onClick={() => exportToCsv('medinest-appointments', rows.map((e) => ({ Token: e.tokenNo, Patient: patientMap.get(e.patientId)?.name, Date: e.scheduledDate, Slot: e.slotTime, Type: e.visitType, Status: e.status })))}>
            Export CSV
          </Button>
        }
      />
      <DataTable rows={rows} loading={loading} columns={columns} rowKey={(r) => r.id} toolbar={<SearchBar value={search} onChange={setSearch} placeholder="Search token or patient..." className="max-w-sm" />} />
    </div>
  );
};

export const AdminStaffPage: React.FC = () => {
  const toast = useToast();
  const { data, loading } = useAsyncData(() => services.auth.listStaff(), []);
  const staff = data?.data ?? [];

  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'pharmacy' as 'doctor' | 'pharmacy' | 'admin',
    password: '',
    credentials: '',
    specialization: '',
  });

  const toggle = async (user: UserAccount) => {
    try {
      await services.auth.toggleStaffActive(user.id);
      notifyDataChanged();
      toast.success('Updated staff access', `${user.name} is now ${user.active ? 'inactive' : 'active'}.`);
    } catch (err) {
      toast.error('Cannot update staff', err instanceof Error ? err.message : undefined);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await services.auth.createStaff(form);
      notifyDataChanged();
      toast.success('Staff account created', `${form.name} can now sign in with their email & password.`);
      setAddOpen(false);
      setForm({ name: '', email: '', phone: '', role: 'pharmacy', password: '', credentials: '', specialization: '' });
    } catch (err) {
      toast.error('Failed to add staff', err instanceof Error ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  };

  const columns: ColumnDef<UserAccount>[] = [
    { key: 'name', header: 'Name', render: (r) => <div><div className="font-medium text-ink">{r.name}</div><div className="text-xs text-ink-muted">{r.email}</div></div> },
    { key: 'role', header: 'Role', render: (r) => <Badge tone="primary" className="capitalize">{r.role}</Badge> },
    { key: 'cred', header: 'Credentials', render: (r) => <span className="text-xs text-ink-secondary">{r.credentials ?? '—'}</span> },
    { key: 'status', header: 'Status', render: (r) => <Badge tone={r.active ? 'success' : 'danger'}>{r.active ? 'Active' : 'Inactive'}</Badge> },
    { key: 'act', header: '', render: (r) => <Button size="sm" variant="outline" onClick={() => toggle(r)}>{r.active ? 'Deactivate' : 'Activate'}</Button> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff & Roles"
        subtitle="Onboard doctors, pharmacists, and clinic admins with server-enforced RBAC."
        actions={
          <Button leftIcon={<UserPlus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>
            Add Staff
          </Button>
        }
      />
      <DataTable rows={staff} loading={loading} columns={columns} rowKey={(r) => r.id} />

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Clinic Staff Member">
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Full Name" required><Input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Dr. / Staff name" /></FormField>
            <FormField label="Role" required>
              <Select
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as 'doctor' | 'pharmacy' | 'admin' }))}
                options={[
                  { value: 'doctor', label: 'Doctor' },
                  { value: 'pharmacy', label: 'Pharmacy' },
                  { value: 'admin', label: 'Admin' },
                ]}
              />
            </FormField>
            <FormField label="Email" required><Input required type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="name@clinic.in" /></FormField>
            <FormField label="Phone" required><Input required value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+91 98XXX XXXXX" /></FormField>
            <FormField label="Credentials"><Input value={form.credentials} onChange={(e) => setForm((f) => ({ ...f, credentials: e.target.value }))} placeholder="MBBS / B.Pharm" /></FormField>
            <FormField label="Temporary Password" required hint="Min 8 chars"><Input required minLength={8} type="password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} /></FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" loading={creating}>Create Account</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const AdminReportsPage: React.FC = () => {
  const { data, loading } = useAsyncData(() => services.billing.list({ limit: 200 }), []);
  if (loading) return <Skeleton className="h-40 w-full" />;
  const bills = data?.data ?? [];
  const totalBilled = bills.filter((b) => b.status !== 'voided').reduce((s, b) => s + b.grandTotal, 0);
  const totalPaid = bills.filter((b) => b.status !== 'voided').reduce((s, b) => s + b.amountPaid, 0);
  const totalVoided = bills.filter((b) => b.status === 'voided').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clinic Reports"
        subtitle="Download CSV exports for billing, inventory, and patient visits."
        actions={
          <Button leftIcon={<Download className="h-4 w-4" />} onClick={() => exportToCsv('medinest-bills-report', bills.map((b) => ({ Invoice: b.invoiceNo, Status: b.status, Subtotal: b.subtotal, Tax: b.taxTotal, Discount: b.discountAmount, GrandTotal: b.grandTotal, Paid: b.amountPaid, Balance: b.balanceDue, CreatedAt: b.createdAt })))}>
            Export Billing CSV
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Gross Billed" value={formatMoney(totalBilled)} tone="primary" />
        <StatCard label="Total Collected" value={formatMoney(totalPaid)} tone="success" />
        <StatCard label="Voided Invoices" value={totalVoided} tone="danger" />
      </div>
    </div>
  );
};

export const AdminAuditPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const { data, loading } = useAsyncData(() => services.audit.list({ limit: 200 }), []);
  const logs = data?.data ?? [];

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? logs.filter((l) => l.action.toLowerCase().includes(q) || l.actorName.toLowerCase().includes(q) || l.summary.toLowerCase().includes(q)) : logs;
  }, [logs, search]);

  const columns: ColumnDef<AuditLogEntry>[] = [
    { key: 'time', header: 'Timestamp', sortValue: (r) => r.createdAt, render: (r) => <span className="text-xs tabular-nums text-ink-muted">{format(parseISO(r.createdAt), 'dd MMM, HH:mm')}</span> },
    { key: 'action', header: 'Action', render: (r) => <Badge tone="info" className="font-mono">{r.action}</Badge> },
    { key: 'actor', header: 'Actor', render: (r) => <div><div className="text-xs font-medium text-ink">{r.actorName}</div><div className="text-[10px] capitalize text-ink-muted">{r.actorRole}</div></div> },
    { key: 'summary', header: 'Summary', render: (r) => <span className="text-xs text-ink-secondary">{r.summary}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Audit Log" subtitle="Immutable trail of clinical transitions, signed prescriptions, dispensed batches, and billing events." badge={<Badge tone="primary"><ShieldCheck className="h-3 w-3" /> Read-only</Badge>} />
      <DataTable rows={rows} loading={loading} columns={columns} rowKey={(r) => r.id} toolbar={<SearchBar value={search} onChange={setSearch} placeholder="Filter action, actor, or note..." className="max-w-sm" />} />
    </div>
  );
};

export const AdminSettingsPage: React.FC = () => {
  const toast = useToast();
  const { data, loading } = useAsyncData(() => services.clinic.getSettings(), []);
  const [form, setForm] = useState<ClinicRuntimeSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data?.data) setForm(data.data);
  }, [data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      await services.clinic.updateSettings(form);
      notifyDataChanged();
      toast.success('Clinic settings saved', 'Fee and queue defaults updated.');
    } catch (err) {
      toast.error('Failed to save settings', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  if (loading || !form) return <Skeleton className="h-64 w-full max-w-2xl" />;

  return (
    <div className="space-y-6">
      <PageHeader title="Clinic Settings" subtitle="Runtime settings synced across booking, consultation billing, and queue wait estimates." />
      <Card className="max-w-2xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Clinic Name"><Input value={form.clinicName} onChange={(e) => setForm((f) => f && { ...f, clinicName: e.target.value })} /></FormField>
            <FormField label="Tagline"><Input value={form.tagline} onChange={(e) => setForm((f) => f && { ...f, tagline: e.target.value })} /></FormField>
            <FormField label="New Consultation Fee"><Input type="number" value={form.newConsultationFee} onChange={(e) => setForm((f) => f && { ...f, newConsultationFee: Number(e.target.value) })} /></FormField>
            <FormField label="Follow-up Fee"><Input type="number" value={form.followUpFee} onChange={(e) => setForm((f) => f && { ...f, followUpFee: Number(e.target.value) })} /></FormField>
            <FormField label="Avg Minutes / Patient"><Input type="number" value={form.avgMinutesPerPatient} onChange={(e) => setForm((f) => f && { ...f, avgMinutesPerPatient: Number(e.target.value) })} /></FormField>
            <FormField label="Urgent Expiry Alert (Days)"><Input type="number" value={form.expiryUrgentDays} onChange={(e) => setForm((f) => f && { ...f, expiryUrgentDays: Number(e.target.value) })} /></FormField>
          </div>
          <Button type="submit" loading={saving}>Save Settings</Button>
        </form>
      </Card>
    </div>
  );
};
