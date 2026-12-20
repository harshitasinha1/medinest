import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, CreditCard, PackagePlus, Pill, Plus, Printer, Trash2 } from 'lucide-react';
import { CLINIC_CONFIG, formatMoney, type PaymentMethod } from '@/config/clinic';
import { computeInventoryAlerts, daysUntilExpiry, getMedicineAvailableStock, sortBatchesFEFO, suggestFefoAllocation } from '@/domain/fefo';
import { services } from '@/services';
import { BillPrintSheet } from '@/components/common/PrintTemplates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, StatCard } from '@/components/ui/Card';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { FormField, Input, Select } from '@/components/ui/FormControls';
import { Modal } from '@/components/ui/Overlays';
import { EmptyState, PageHeader, SearchBar, Skeleton, Tabs } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { notifyDataChanged, useAsyncData } from '@/hooks/useClinicData';
import type { Bill, DispenseLinePayload, Medicine } from '@/types/models';

export const PharmacyQueuePage: React.FC = () => {
  const navigate = useNavigate();
  const { data, loading } = useAsyncData(async () => {
    const [rxRes, patRes, encRes, medRes, batchRes, cfgRes] = await Promise.all([
      services.prescriptions.list({ limit: 200 }),
      services.patients.list({ limit: 200 }),
      services.encounters.list({ limit: 200 }),
      services.inventory.listMedicines({ limit: 200 }),
      services.inventory.listBatches(),
      services.clinic.getSettings(),
    ]);
    return {
      prescriptions: rxRes.data,
      patients: patRes.data,
      encounters: encRes.data,
      medicines: medRes.data,
      batches: batchRes.data,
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

  const patientMap = new Map(data.patients.map((p) => [p.id, p]));
  const alerts = computeInventoryAlerts(data.medicines, data.batches, data.settings.expiryUrgentDays, data.settings.expiryWarningDays);
  const queue = data.prescriptions
    .filter((r) => r.status === 'signed' || r.status === 'partially_dispensed')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return (
    <div className="space-y-6">
      <PageHeader title="Dispense Queue" subtitle="Signed prescriptions from consultation arrive here automatically with FEFO batch suggestions." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pending Rx" value={queue.length} icon={<Pill className="h-4 w-4" />} tone="primary" />
        <StatCard label="Low Stock" value={alerts.lowStock.length} icon={<AlertTriangle className="h-4 w-4" />} tone="warm" onClick={() => navigate('/pharmacy/alerts')} />
        <StatCard label="Expiring ≤30d" value={alerts.expiring30.length} icon={<AlertTriangle className="h-4 w-4" />} tone="danger" onClick={() => navigate('/pharmacy/alerts')} />
        <StatCard label="Expired Batches" value={alerts.expired.length} icon={<AlertTriangle className="h-4 w-4" />} tone="danger" onClick={() => navigate('/pharmacy/alerts')} />
      </div>

      {queue.length === 0 ? (
        <EmptyState title="Dispense queue is clear" description="All signed prescriptions have been dispensed." icon={<CheckCircle2 className="h-6 w-6" />} />
      ) : (
        <div className="space-y-3">
          {queue.map((rx) => {
            const pat = patientMap.get(rx.patientId);
            const enc = data.encounters.find((e) => e.id === rx.encounterId);
            return (
              <Card key={rx.id} className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-serif font-semibold text-ink">{pat?.name ?? 'Patient'}</span>
                    {enc && <Badge tone="neutral">Token #{enc.tokenNo}</Badge>}
                    <Badge tone={rx.status === 'partially_dispensed' ? 'warning' : 'info'}>
                      {rx.status === 'partially_dispensed' ? 'Partial Dispense' : 'Ready to Dispense'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink-secondary">{rx.diagnosis}</p>
                  <p className="mt-1 text-xs text-ink-muted tabular-nums">
                    {rx.items.length} medicines • Signed {format(parseISO(rx.signedAt ?? rx.createdAt), 'hh:mm a')}
                  </p>
                </div>
                <Link to={`/pharmacy/dispense/${rx.id}`}>
                  <Button rightIcon={<ArrowRight className="h-4 w-4" />}>Open FEFO Workbench</Button>
                </Link>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const DispenseWorkbenchPage: React.FC = () => {
  const { prescriptionId } = useParams<{ prescriptionId: string }>();
  const { actor } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const { data, loading } = useAsyncData(
    async () => {
      if (!prescriptionId) throw new Error('Missing Rx ID');
      const [rxRes, batchRes, cfgRes] = await Promise.all([
        services.prescriptions.getById(prescriptionId),
        services.inventory.listBatches(),
        services.clinic.getSettings(),
      ]);
      const patRes = await services.patients.getById(rxRes.data.patientId);
      return {
        rx: rxRes.data,
        patient: patRes.data,
        batches: batchRes.data,
        taxRate: cfgRes.data.pharmacyTaxRate,
      };
    },
    [prescriptionId],
    { enabled: Boolean(prescriptionId) }
  );

  const [allocMap, setAllocMap] = useState<Record<string, Record<string, number>>>({});
  const [seededForRx, setSeededForRx] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!data || seededForRx === data.rx.id) return;
    const map: Record<string, Record<string, number>> = {};
    for (const item of data.rx.items) {
      const remaining = Math.max(0, item.prescribedQty - item.dispensedQty);
      const medBatches = data.batches.filter((b) => b.medicineId === item.medicineId);
      const { allocations } = suggestFefoAllocation(medBatches, remaining);
      map[item.id] = {};
      allocations.forEach((a) => {
        map[item.id][a.batchId] = a.suggestedQty;
      });
    }
    setAllocMap(map);
    setSeededForRx(data.rx.id);
  }, [data, seededForRx]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!data) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-ink-secondary">Prescription not found.</p>
        <Link to="/pharmacy" className="mt-4 inline-block"><Button>Back to Queue</Button></Link>
      </Card>
    );
  }

  const { rx, patient, batches, taxRate } = data;

  const updateAlloc = (itemId: string, batchId: string, qty: number) => {
    setAllocMap((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] ?? {}), [batchId]: Math.max(0, qty) },
    }));
  };

  const cartLines = rx.items.flatMap((item) => {
    const batchQtys = allocMap[item.id] ?? {};
    return Object.entries(batchQtys)
      .filter(([, q]) => q > 0)
      .map(([batchId, qty]) => {
        const batch = batches.find((b) => b.id === batchId);
        return {
          medicineName: item.medicineName,
          batchNumber: batch?.batchNumber ?? batchId,
          qty,
          unitPrice: batch?.unitPrice ?? 0,
          subtotal: (batch?.unitPrice ?? 0) * qty,
        };
      });
  });

  const cartSubtotal = cartLines.reduce((s, l) => s + l.subtotal, 0);
  const cartTax = cartSubtotal * taxRate;
  const cartTotal = cartSubtotal + cartTax;

  const handleDispense = async () => {
    if (!actor) return;
    const payload: DispenseLinePayload[] = rx.items.map((item) => ({
      prescriptionItemId: item.id,
      medicineId: item.medicineId,
      allocations: Object.entries(allocMap[item.id] ?? {})
        .filter(([, qty]) => qty > 0)
        .map(([batchId, quantity]) => ({ batchId, quantity })),
    }));
    if (cartLines.length === 0) {
      toast.error('Nothing selected', 'Allocate at least 1 unit from a valid batch.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await services.dispense.dispensePrescription(rx.id, payload, actor);
      notifyDataChanged();
      toast.success('Dispensed & billed!', `Updated ${res.data.bill.invoiceNo} and deducted batch stock.`);
      navigate('/pharmacy/bills');
    } catch (err) {
      toast.error('Dispense blocked', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="FEFO Dispense Workbench"
        subtitle={`${patient.name} (${patient.uhid}) • ${rx.diagnosis}`}
        actions={
          <Link to="/pharmacy">
            <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
              Back to Queue
            </Button>
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-4">
          {rx.items.map((item) => {
            const remaining = Math.max(0, item.prescribedQty - item.dispensedQty);
            const allBatches = sortBatchesFEFO(
              batches.filter((b) => b.medicineId === item.medicineId),
              true
            );
            const selectedSum = Object.values(allocMap[item.id] ?? {}).reduce((a, b) => a + b, 0);

            return (
              <Card key={item.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-base font-semibold text-ink">{item.medicineName}</h3>
                    <p className="text-xs text-ink-muted tabular-nums">
                      Prescribed: {item.prescribedQty} • Already dispensed: {item.dispensedQty} • Remaining: {remaining}
                    </p>
                  </div>
                  <Badge tone={selectedSum === remaining ? 'success' : selectedSum > 0 ? 'warning' : 'neutral'}>
                    Allocated: {selectedSum} / {remaining}
                  </Badge>
                </div>

                <div className="overflow-x-auto">
                  <table className="min-w-full text-xs divide-y divide-line">
                    <thead>
                      <tr className="text-left text-ink-muted">
                        <th className="py-2 pr-3">Batch</th>
                        <th className="py-2 pr-3">Expiry</th>
                        <th className="py-2 pr-3">Available</th>
                        <th className="py-2 pr-3">MRP</th>
                        <th className="py-2 text-right">Dispense Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line tabular-nums">
                      {allBatches.map((batch, idx) => {
                        const days = daysUntilExpiry(batch.expiryDate);
                        const expired = days < 0;
                        const qty = allocMap[item.id]?.[batch.id] ?? 0;
                        return (
                          <tr key={batch.id} className={expired ? 'bg-status-danger-bg/50 opacity-75' : ''}>
                            <td className="py-2 pr-3 font-mono font-medium">
                              {batch.batchNumber}{' '}
                              {!expired && idx === 0 && <Badge tone="primary">FEFO</Badge>}
                            </td>
                            <td className="py-2 pr-3">
                              {batch.expiryDate}{' '}
                              {expired ? (
                                <Badge tone="danger">Expired</Badge>
                              ) : days <= 30 ? (
                                <Badge tone="warm">{days}d left</Badge>
                              ) : null}
                            </td>
                            <td className="py-2 pr-3">{batch.quantityOnHand}</td>
                            <td className="py-2 pr-3">{formatMoney(batch.unitPrice)}</td>
                            <td className="py-2 text-right">
                              <Input
                                type="number"
                                min={0}
                                max={batch.quantityOnHand}
                                disabled={expired}
                                value={qty}
                                onChange={(e) =>
                                  updateAlloc(item.id, batch.id, Math.min(batch.quantityOnHand, Number(e.target.value)))
                                }
                                className="ml-auto h-8 w-20 text-right tabular-nums"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            );
          })}
        </div>

        <Card className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
          <h2 className="font-serif text-base font-semibold text-ink">Cart Summary</h2>
          {cartLines.length === 0 ? (
            <p className="text-xs text-ink-muted">No units allocated yet.</p>
          ) : (
            <div className="space-y-2 text-xs tabular-nums">
              {cartLines.map((l, i) => (
                <div key={i} className="flex justify-between gap-2">
                  <span className="truncate text-ink-secondary">
                    {l.qty}× {l.medicineName} <span className="font-mono text-[10px]">({l.batchNumber})</span>
                  </span>
                  <span className="font-medium text-ink">{formatMoney(l.subtotal)}</span>
                </div>
              ))}
              <div className="border-t border-line pt-2 space-y-1">
                <div className="flex justify-between text-ink-secondary"><span>Subtotal</span><span>{formatMoney(cartSubtotal)}</span></div>
                <div className="flex justify-between text-ink-secondary"><span>{CLINIC_CONFIG.locale.taxLabel} ({Math.round(taxRate * 100)}%)</span><span>{formatMoney(cartTax)}</span></div>
                <div className="flex justify-between text-sm font-bold text-ink pt-1"><span>Est. Pharmacy Total</span><span>{formatMoney(cartTotal)}</span></div>
              </div>
            </div>
          )}
          <Button className="w-full" loading={submitting} onClick={handleDispense}>
            Confirm Dispense &amp; Update Bill
          </Button>
          <p className="text-[11px] text-ink-muted">
            Supports partial dispense and automatic 2-batch FEFO splits.
          </p>
        </Card>
      </div>
    </div>
  );
};

export const PharmacyInventoryPage: React.FC = () => {
  const { actor } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [medOpen, setMedOpen] = useState(false);
  const [medForm, setMedForm] = useState({
    name: '',
    genericName: '',
    category: 'General',
    form: 'tablet' as Medicine['form'],
    strength: '',
    unit: 'tab',
    lowStockThreshold: 20,
    allergyTagsText: '',
  });

  const { data, loading } = useAsyncData(async () => {
    const [medRes, batchRes] = await Promise.all([
      services.inventory.listMedicines({ limit: 200 }),
      services.inventory.listBatches(),
    ]);
    return { medicines: medRes.data, batches: batchRes.data };
  }, []);

  const medicines = data?.medicines ?? [];
  const batches = data?.batches ?? [];

  const [form, setForm] = useState({ medicineId: '', batchNumber: '', expiryDate: '', quantityOnHand: 30, unitPrice: 10, costPrice: 6, supplier: 'Sahyadri Pharma' });

  useEffect(() => {
    if (!form.medicineId && medicines.length > 0) {
      setForm((f) => ({ ...f, medicineId: medicines[0].id }));
    }
  }, [medicines, form.medicineId]);

  const meds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? medicines.filter((m) => m.name.toLowerCase().includes(q) || m.genericName.toLowerCase().includes(q)) : medicines;
  }, [medicines, search]);

  const columns: ColumnDef<Medicine>[] = [
    { key: 'name', header: 'Medicine', sortValue: (r) => r.name, render: (r) => <div><div className="font-medium text-ink">{r.name}</div><div className="text-xs text-ink-muted">{r.genericName} • {r.category}</div></div> },
    { key: 'stock', header: 'Valid Stock', sortValue: (r) => getMedicineAvailableStock(r.id, batches), render: (r) => {
      const stock = getMedicineAvailableStock(r.id, batches);
      return <Badge tone={stock <= r.lowStockThreshold ? 'warm' : 'success'} className="tabular-nums">{stock} {r.unit}s</Badge>;
    }},
    { key: 'batches', header: 'Batches', render: (r) => {
      const bs = batches.filter((b) => b.medicineId === r.id);
      return (
        <div className="flex flex-wrap gap-1.5">
          {bs.map((b) => {
            const days = daysUntilExpiry(b.expiryDate);
            return (
              <Badge key={b.id} tone={days < 0 ? 'danger' : days <= 30 ? 'warm' : 'neutral'} className="font-mono tabular-nums">
                {b.batchNumber}: {b.quantityOnHand}
              </Badge>
            );
          })}
        </div>
      );
    }},
  ];

  const handleAddBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    try {
      await services.inventory.addBatch(form, actor);
      notifyDataChanged();
      toast.success('Batch added', `${form.batchNumber} received into stock.`);
      setAddOpen(false);
    } catch (err) {
      toast.error('Failed to add batch', err instanceof Error ? err.message : undefined);
    }
  };

  const handleAddMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await services.inventory.addMedicine({
        name: medForm.name,
        genericName: medForm.genericName,
        category: medForm.category,
        form: medForm.form,
        strength: medForm.strength,
        unit: medForm.unit,
        lowStockThreshold: medForm.lowStockThreshold,
        allergyTags: medForm.allergyTagsText.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
      });
      notifyDataChanged();
      toast.success('Medicine added', `${res.data.name} is now available in Rx builder & inventory.`);
      setMedOpen(false);
      setMedForm({ name: '', genericName: '', category: 'General', form: 'tablet', strength: '', unit: 'tab', lowStockThreshold: 20, allergyTagsText: '' });
    } catch (err) {
      toast.error('Failed to add medicine', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Medicine Inventory & Batches"
        subtitle="Track batch numbers, expiry dates, and FEFO stock separately from the medicine catalog."
        actions={
          <>
            <Button variant="outline" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setMedOpen(true)}>Add Medicine</Button>
            <Button leftIcon={<PackagePlus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>Receive Batch</Button>
          </>
        }
      />
      <DataTable
        rows={meds}
        loading={loading}
        columns={columns}
        rowKey={(r) => r.id}
        toolbar={<SearchBar value={search} onChange={setSearch} placeholder="Search medicine or generic..." className="max-w-sm" />}
      />

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Receive New Medicine Batch">
        <form onSubmit={handleAddBatch} className="space-y-3">
          <FormField label="Medicine" required>
            <Select value={form.medicineId} onChange={(e) => setForm((f) => ({ ...f, medicineId: e.target.value }))} options={medicines.map((m) => ({ value: m.id, label: m.name }))} />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Batch Number" required><Input required value={form.batchNumber} onChange={(e) => setForm((f) => ({ ...f, batchNumber: e.target.value }))} placeholder="e.g. PCM-2506A" /></FormField>
            <FormField label="Expiry Date" required><Input required type="date" value={form.expiryDate} onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))} /></FormField>
            <FormField label="Quantity" required><Input required type="number" min={1} value={form.quantityOnHand} onChange={(e) => setForm((f) => ({ ...f, quantityOnHand: Number(e.target.value) }))} /></FormField>
            <FormField label="MRP / Unit Price" required><Input required type="number" step="0.1" value={form.unitPrice} onChange={(e) => setForm((f) => ({ ...f, unitPrice: Number(e.target.value) }))} /></FormField>
          </div>
          <FormField label="Supplier" required><Input required value={form.supplier} onChange={(e) => setForm((f) => ({ ...f, supplier: e.target.value }))} /></FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit">Add to Inventory</Button>
          </div>
        </form>
      </Modal>

      <Modal open={medOpen} onClose={() => setMedOpen(false)} title="Add Medicine to Catalog">
        <form onSubmit={handleAddMedicine} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Brand / Display Name" required><Input required value={medForm.name} onChange={(e) => setMedForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Dolo 650mg" /></FormField>
            <FormField label="Generic Name" required><Input required value={medForm.genericName} onChange={(e) => setMedForm((f) => ({ ...f, genericName: e.target.value }))} placeholder="e.g. Paracetamol" /></FormField>
            <FormField label="Category" required><Input required value={medForm.category} onChange={(e) => setMedForm((f) => ({ ...f, category: e.target.value }))} placeholder="Analgesic" /></FormField>
            <FormField label="Strength" required><Input required value={medForm.strength} onChange={(e) => setMedForm((f) => ({ ...f, strength: e.target.value }))} placeholder="650mg" /></FormField>
            <FormField label="Form">
              <Select
                value={medForm.form}
                onChange={(e) => setMedForm((f) => ({ ...f, form: e.target.value as Medicine['form'] }))}
                options={[
                  { value: 'tablet', label: 'Tablet' },
                  { value: 'capsule', label: 'Capsule' },
                  { value: 'syrup', label: 'Syrup' },
                  { value: 'drops', label: 'Drops' },
                  { value: 'injection', label: 'Injection' },
                  { value: 'ointment', label: 'Ointment' },
                ]}
              />
            </FormField>
            <FormField label="Low Stock Alert Threshold"><Input type="number" min={1} value={medForm.lowStockThreshold} onChange={(e) => setMedForm((f) => ({ ...f, lowStockThreshold: Number(e.target.value) }))} /></FormField>
          </div>
          <FormField label="Allergy Tags (comma-separated)" hint="Used for automatic drug-allergy alerts in Consultation (e.g. penicillin, nsaid).">
            <Input value={medForm.allergyTagsText} onChange={(e) => setMedForm((f) => ({ ...f, allergyTagsText: e.target.value }))} placeholder="Optional" />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setMedOpen(false)}>Cancel</Button>
            <Button type="submit">Save Medicine</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const PharmacyAlertsPage: React.FC = () => {
  const { actor } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('expired');
  const { data, loading } = useAsyncData(async () => {
    const [medRes, batchRes, cfgRes] = await Promise.all([
      services.inventory.listMedicines({ limit: 200 }),
      services.inventory.listBatches(),
      services.clinic.getSettings(),
    ]);
    return { medicines: medRes.data, batches: batchRes.data, settings: cfgRes.data };
  }, []);

  if (loading || !data) return <Skeleton className="h-64 w-full" />;
  const alerts = computeInventoryAlerts(data.medicines, data.batches, data.settings.expiryUrgentDays, data.settings.expiryWarningDays);

  const writeOffExpired = async (batchId: string, qty: number, batchNumber: string) => {
    if (!actor) return;
    try {
      await services.inventory.adjustBatchQty(batchId, -qty, 'Expired batch write-off', actor);
      notifyDataChanged();
      toast.success('Expired batch written off', `Cleared ${qty} units from ${batchNumber} (logged in Audit).`);
    } catch (err) {
      toast.error('Write-off failed', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Stock & Expiry Alerts" subtitle="Proactive alerts for low stock, near-expiry windows (30d / 90d), and expired batches." />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'expired', label: 'Expired', count: alerts.expired.length },
          { id: '30d', label: 'Expiring ≤30d', count: alerts.expiring30.length },
          { id: '90d', label: 'Expiring 31–90d', count: alerts.expiring90.length },
          { id: 'low', label: 'Low Stock', count: alerts.lowStock.length },
        ]}
      />
      <div className="space-y-3">
        {tab === 'expired' && alerts.expired.map(({ batch, medicine, daysLeft }) => (
          <Card key={batch.id} className="flex flex-wrap items-center justify-between gap-3 border-status-danger/30 bg-status-danger-bg/30">
            <div><div className="font-semibold text-ink">{medicine?.name}</div><div className="text-xs text-ink-muted font-mono">Batch {batch.batchNumber} • Expired {Math.abs(daysLeft)}d ago</div></div>
            <div className="flex items-center gap-2">
              <Badge tone="danger">{batch.quantityOnHand} blocked</Badge>
              <Button size="sm" variant="outline" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => writeOffExpired(batch.id, batch.quantityOnHand, batch.batchNumber)}>
                Write Off
              </Button>
            </div>
          </Card>
        ))}
        {tab === '30d' && alerts.expiring30.map(({ batch, medicine, daysLeft }) => (
          <Card key={batch.id} className="flex items-center justify-between">
            <div><div className="font-semibold text-ink">{medicine?.name}</div><div className="text-xs text-ink-muted font-mono">Batch {batch.batchNumber} • Exp {batch.expiryDate}</div></div>
            <Badge tone="warm">{daysLeft}d left • {batch.quantityOnHand} qty</Badge>
          </Card>
        ))}
        {tab === '90d' && alerts.expiring90.map(({ batch, medicine, daysLeft }) => (
          <Card key={batch.id} className="flex items-center justify-between">
            <div><div className="font-semibold text-ink">{medicine?.name}</div><div className="text-xs text-ink-muted font-mono">Batch {batch.batchNumber} • Exp {batch.expiryDate}</div></div>
            <Badge tone="warning">{daysLeft}d left • {batch.quantityOnHand} qty</Badge>
          </Card>
        ))}
        {tab === 'low' && alerts.lowStock.map(({ medicine, availableStock }) => (
          <Card key={medicine.id} className="flex items-center justify-between">
            <div><div className="font-semibold text-ink">{medicine.name}</div><div className="text-xs text-ink-muted">Threshold: {medicine.lowStockThreshold} {medicine.unit}s</div></div>
            <Badge tone="warm">{availableStock} valid left</Badge>
          </Card>
        ))}
      </div>
    </div>
  );
};

export const PharmacyBillsPage: React.FC = () => {
  const { actor } = useAuth();
  const toast = useToast();
  const { data, loading } = useAsyncData(async () => {
    const [billRes, patRes] = await Promise.all([
      services.billing.list({ limit: 200 }),
      services.patients.list({ limit: 200 }),
    ]);
    return { bills: billRes.data, patients: patRes.data };
  }, []);

  const patientMap = new Map((data?.patients ?? []).map((p) => [p.id, p]));
  const [printBill, setPrintBill] = useState<Bill | null>(null);
  const [payBill, setPayBill] = useState<Bill | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi');
  const [payRef, setPayRef] = useState('');
  const [discount, setDiscount] = useState(0);
  const [discountReason, setDiscountReason] = useState('');

  const openPayment = (bill: Bill) => {
    setPayBill(bill);
    setPayAmount(bill.balanceDue);
    setDiscount(bill.discountAmount);
    setDiscountReason(bill.discountReason ?? '');
    setPayRef('');
  };

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !payBill) return;
    try {
      await services.billing.recordPayment(
        { billId: payBill.id, amount: payAmount, method: payMethod, reference: payRef || undefined, discountAmount: discount, discountReason: discountReason || undefined },
        actor
      );
      notifyDataChanged();
      toast.success('Payment recorded', `Updated ${payBill.invoiceNo}`);
      setPayBill(null);
    } catch (err) {
      toast.error('Payment failed', err instanceof Error ? err.message : undefined);
    }
  };

  const columns: ColumnDef<Bill>[] = [
    { key: 'inv', header: 'Invoice', sortValue: (r) => r.invoiceNo, render: (r) => <span className="font-mono text-xs font-semibold text-ink">{r.invoiceNo}</span> },
    { key: 'pat', header: 'Patient', render: (r) => <span className="font-medium text-ink">{patientMap.get(r.patientId)?.name ?? 'Patient'}</span> },
    { key: 'total', header: 'Total', sortValue: (r) => r.grandTotal, render: (r) => <span className="tabular-nums font-medium">{formatMoney(r.grandTotal)}</span> },
    { key: 'due', header: 'Balance', sortValue: (r) => r.balanceDue, render: (r) => <span className={`tabular-nums font-medium ${r.balanceDue > 0 && r.status !== 'voided' ? 'text-warm' : 'text-ink-muted'}`}>{formatMoney(r.balanceDue)}</span> },
    { key: 'status', header: 'Status', render: (r) => <Badge tone={r.status === 'paid' ? 'success' : r.status === 'voided' ? 'danger' : r.status === 'partial' ? 'warning' : 'neutral'}>{r.status}</Badge> },
    { key: 'act', header: '', render: (r) => (
      <div className="flex items-center gap-1.5 justify-end">
        {r.status !== 'paid' && r.status !== 'voided' && (
          <Button size="sm" onClick={() => openPayment(r)} leftIcon={<CreditCard className="h-3.5 w-3.5" />}>Collect</Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setPrintBill(r)} leftIcon={<Printer className="h-3.5 w-3.5" />}>Receipt</Button>
      </div>
    )},
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Pharmacy & Clinic Bills" subtitle="Split payments, discount tracking, GST breakdown, and printable receipts." />
      <DataTable rows={data?.bills ?? []} loading={loading} columns={columns} rowKey={(r) => r.id} />

      <Modal open={Boolean(payBill)} onClose={() => setPayBill(null)} title={`Collect Payment — ${payBill?.invoiceNo}`} size="sm">
        <form onSubmit={handleCollect} className="space-y-3">
          <FormField label="Amount to Collect" required><Input type="number" step="0.01" min={0} value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} /></FormField>
          <FormField label="Payment Mode">
            <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} options={CLINIC_CONFIG.paymentMethods.map((m) => ({ value: m.value, label: m.label }))} />
          </FormField>
          <FormField label="Reference / Txn ID"><Input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Optional UPI/Card ref" /></FormField>
          <div className="grid grid-cols-2 gap-2">
            <FormField label="Discount"><Input type="number" min={0} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} /></FormField>
            <FormField label="Reason"><Input value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} placeholder="Optional" /></FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setPayBill(null)}>Cancel</Button>
            <Button type="submit">Record Payment</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(printBill)} onClose={() => setPrintBill(null)} title="Bill Receipt Preview" size="lg" footer={<><Button variant="outline" onClick={() => setPrintBill(null)}>Close</Button><Button onClick={() => window.print()} leftIcon={<Printer className="h-4 w-4" />}>Print Receipt</Button></>}>
        {printBill && <BillPrintSheet bill={printBill} patient={patientMap.get(printBill.patientId)} />}
      </Modal>
    </div>
  );
};
