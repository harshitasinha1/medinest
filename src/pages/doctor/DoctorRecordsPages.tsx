import React, { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Printer } from 'lucide-react';
import { services } from '@/services';
import { PrescriptionPrintSheet } from '@/components/common/PrintTemplates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Overlays';
import { PageHeader, SearchBar } from '@/components/ui/Primitives';
import { useAsyncData } from '@/hooks/useClinicData';
import type { Patient, Prescription } from '@/types/models';

export const DoctorPatientsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const { data, loading } = useAsyncData(() => services.patients.list({ limit: 200 }), []);
  const patients = data?.data ?? [];

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) => p.name.toLowerCase().includes(q) || p.uhid.toLowerCase().includes(q) || p.phone.includes(q)
    );
  }, [patients, search]);

  const columns: ColumnDef<Patient>[] = [
    { key: 'uhid', header: 'UHID', sortValue: (r) => r.uhid, render: (r) => <span className="font-mono text-xs font-medium text-ink">{r.uhid}</span> },
    { key: 'name', header: 'Patient', sortValue: (r) => r.name, render: (r) => <div><div className="font-medium text-ink">{r.name}</div><div className="text-xs text-ink-muted">{r.gender} • DOB {r.dob}</div></div> },
    { key: 'phone', header: 'Phone', render: (r) => <span className="text-xs tabular-nums text-ink-secondary">{r.phone}</span> },
    { key: 'allergies', header: 'Allergies', render: (r) => r.allergies.length ? <div className="flex flex-wrap gap-1">{r.allergies.map((a) => <Badge key={a} tone="danger">{a}</Badge>)}</div> : <span className="text-xs text-ink-muted">None</span> },
    { key: 'chronic', header: 'Conditions', render: (r) => r.chronicConditions.length ? <div className="flex flex-wrap gap-1">{r.chronicConditions.map((c) => <Badge key={c} tone="warning">{c}</Badge>)}</div> : <span className="text-xs text-ink-muted">—</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Patient Records" subtitle="Longitudinal directory with allergy and chronic condition flags." />
      <DataTable
        rows={rows}
        loading={loading}
        columns={columns}
        rowKey={(r) => r.id}
        toolbar={<SearchBar value={search} onChange={setSearch} placeholder="Search name, UHID, or phone..." className="max-w-sm" />}
      />
    </div>
  );
};

export const DoctorPrescriptionsPage: React.FC = () => {
  const [selected, setSelected] = useState<Prescription | null>(null);
  const { data, loading } = useAsyncData(async () => {
    const [rxRes, patRes, encRes] = await Promise.all([
      services.prescriptions.list({ limit: 200 }),
      services.patients.list({ limit: 200 }),
      services.encounters.list({ limit: 200 }),
    ]);
    return {
      prescriptions: rxRes.data,
      patients: patRes.data,
      encounters: encRes.data,
    };
  }, []);

  const patientMap = new Map((data?.patients ?? []).map((p) => [p.id, p]));
  const encounters = data?.encounters ?? [];

  const columns: ColumnDef<Prescription>[] = [
    { key: 'id', header: 'Rx ID', render: (r) => <span className="font-mono text-xs text-ink">{r.id}</span> },
    { key: 'patient', header: 'Patient', render: (r) => <span className="font-medium text-ink">{patientMap.get(r.patientId)?.name ?? 'Patient'}</span> },
    { key: 'dx', header: 'Diagnosis', render: (r) => <span className="text-xs text-ink-secondary">{r.diagnosis}</span> },
    { key: 'items', header: 'Items', render: (r) => <span className="tabular-nums text-xs">{r.items.length}</span> },
    { key: 'status', header: 'Status', render: (r) => <Badge tone={r.status === 'dispensed' ? 'success' : r.status === 'partially_dispensed' ? 'warning' : 'info'}>{r.status.replace('_', ' ')}</Badge> },
    { key: 'date', header: 'Signed', sortValue: (r) => r.createdAt, render: (r) => <span className="text-xs tabular-nums text-ink-muted">{format(parseISO(r.createdAt), 'dd MMM yyyy')}</span> },
    { key: 'act', header: '', render: (r) => <Button size="sm" variant="outline" onClick={() => setSelected(r)} leftIcon={<Printer className="h-3.5 w-3.5" />}>Print</Button> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Prescriptions" subtitle="All signed prescriptions synced with the pharmacy queue." />
      <DataTable rows={data?.prescriptions ?? []} loading={loading} columns={columns} rowKey={(r) => r.id} />
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Prescription A4 Print View"
        size="xl"
        footer={<><Button variant="outline" onClick={() => setSelected(null)}>Close</Button><Button onClick={() => window.print()} leftIcon={<Printer className="h-4 w-4" />}>Print A4</Button></>}
      >
        {selected && <PrescriptionPrintSheet prescription={selected} patient={patientMap.get(selected.patientId)} encounter={encounters.find((e) => e.id === selected.encounterId)} />}
      </Modal>
    </div>
  );
};
