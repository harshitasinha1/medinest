import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Printer,
  Save,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { calculatePrescribedQty, findAllergyConflicts, formatDosagePattern, TIMING_LABEL } from '@/domain/dosage';
import { getMedicineAvailableStock } from '@/domain/fefo';
import { services } from '@/services';
import { PrescriptionPrintSheet } from '@/components/common/PrintTemplates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Combobox } from '@/components/ui/Combobox';
import { FormField, Input, Select, Textarea } from '@/components/ui/FormControls';
import { Modal } from '@/components/ui/Overlays';
import { PageHeader, Skeleton } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { notifyDataChanged, useAsyncData } from '@/hooks/useClinicData';
import type { ClinicalNotes, Prescription, PrescriptionItem, Vitals } from '@/types/models';

type DraftRxItem = Omit<PrescriptionItem, 'id' | 'dispensedQty'> & { tempId: string; conflictAllergies: string[] };

export const ConsultationPage: React.FC = () => {
  const { encounterId } = useParams<{ encounterId: string }>();
  const { actor } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const { data, loading } = useAsyncData(
    async () => {
      if (!encounterId) throw new Error('Missing encounter id');
      const [encRes, medRes, batchRes] = await Promise.all([
        services.encounters.getById(encounterId),
        services.inventory.listMedicines({ limit: 200 }),
        services.inventory.listBatches(),
      ]);
      const enc = encRes.data;
      const [patRes, historyRes, draft] = await Promise.all([
        services.patients.getById(enc.patientId),
        services.encounters.list({ patientId: enc.patientId, limit: 20 }),
        services.encounters.getDraft(encounterId),
      ]);
      return {
        encounter: enc,
        patient: patRes.data,
        pastEncounters: historyRes.data
          .filter((e) => e.id !== enc.id)
          .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate)),
        medicines: medRes.data,
        batches: batchRes.data,
        draft,
      };
    },
    [encounterId],
    { enabled: Boolean(encounterId) }
  );

  const [initialized, setInitialized] = useState(false);
  const [notes, setNotes] = useState<ClinicalNotes>({
    chiefComplaint: '',
    history: '',
    examination: '',
    diagnosis: '',
    advice: '',
    followUpDate: '',
  });
  const [vitals, setVitals] = useState<Vitals>({});
  const [rxItems, setRxItems] = useState<DraftRxItem[]>([]);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [printRx, setPrintRx] = useState<Prescription | null>(null);

  useEffect(() => {
    setInitialized(false);
  }, [encounterId]);

  useEffect(() => {
    if (!data || initialized) return;
    setNotes({
      chiefComplaint: data.draft?.notes?.chiefComplaint ?? data.encounter.notes?.chiefComplaint ?? data.encounter.reason ?? '',
      history: data.draft?.notes?.history ?? data.encounter.notes?.history ?? '',
      examination: data.draft?.notes?.examination ?? data.encounter.notes?.examination ?? '',
      diagnosis: data.draft?.notes?.diagnosis ?? data.encounter.notes?.diagnosis ?? '',
      advice: data.draft?.notes?.advice ?? data.encounter.notes?.advice ?? '',
      followUpDate: data.draft?.notes?.followUpDate ?? data.encounter.notes?.followUpDate ?? '',
    });
    setVitals(data.draft?.vitals ?? data.encounter.vitals ?? {});
    if (data.draft?.savedAt) setDraftSavedAt(data.draft.savedAt);
    setInitialized(true);
  }, [data, initialized]);

  // Auto-save draft 1.2s after changes
  useEffect(() => {
    if (!encounterId || !initialized) return;
    const t = setTimeout(() => {
      services.encounters
        .saveDraft(encounterId, notes, vitals)
        .then((res) => setDraftSavedAt(res.savedAt))
        .catch(() => {});
    }, 1200);
    return () => clearTimeout(t);
  }, [encounterId, initialized, notes, vitals]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <div className="grid gap-5 lg:grid-cols-12">
          <Skeleton className="h-80 lg:col-span-3" />
          <Skeleton className="h-96 lg:col-span-6" />
          <Skeleton className="h-80 lg:col-span-3" />
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-ink-secondary">Encounter not found.</p>
        <Link to="/doctor/queue" className="mt-4 inline-block"><Button>Back to Queue</Button></Link>
      </Card>
    );
  }

  const { encounter, patient, pastEncounters, medicines, batches } = data;

  const medOptions = medicines.map((m) => ({
    id: m.id,
    label: m.name,
    subtitle: `${m.genericName} • ${m.category}`,
    meta: `${getMedicineAvailableStock(m.id, batches)} in stock`,
  }));

  const addMedicine = (medicineId: string) => {
    const med = medicines.find((m) => m.id === medicineId);
    if (!med) return;
    const conflicts = findAllergyConflicts(med, patient.allergies);
    setRxItems((prev) => [
      ...prev,
      {
        tempId: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        medicineId: med.id,
        medicineName: med.name,
        morning: 1,
        afternoon: 0,
        night: 1,
        timing: 'after_food',
        durationDays: 5,
        prescribedQty: calculatePrescribedQty(1, 0, 1, 5),
        instructions: '',
        allergyOverrideNote: '',
        conflictAllergies: conflicts,
      },
    ]);
    if (conflicts.length > 0) {
      toast.error('Allergy conflict detected!', `${med.name} matches patient allergy: ${conflicts.join(', ')}`);
    }
  };

  const updateRxItem = (tempId: string, patch: Partial<DraftRxItem>) => {
    setRxItems((prev) =>
      prev.map((item) => {
        if (item.tempId !== tempId) return item;
        const merged = { ...item, ...patch };
        merged.prescribedQty = calculatePrescribedQty(
          merged.morning,
          merged.afternoon,
          merged.night,
          merged.durationDays
        );
        return merged;
      })
    );
  };

  const repeatLastRx = async () => {
    const res = await services.prescriptions.getLastForPatient(patient.id);
    if (!res.data) {
      toast.info('No previous prescription', 'This patient has no prior signed Rx.');
      return;
    }
    const copied: DraftRxItem[] = res.data.items.map((item) => {
      const med = medicines.find((m) => m.id === item.medicineId);
      const conflicts = med ? findAllergyConflicts(med, patient.allergies) : [];
      return {
        tempId: `copy-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        medicineId: item.medicineId,
        medicineName: item.medicineName,
        morning: item.morning,
        afternoon: item.afternoon,
        night: item.night,
        timing: item.timing,
        durationDays: item.durationDays,
        prescribedQty: item.prescribedQty,
        instructions: item.instructions,
        allergyOverrideNote: '',
        conflictAllergies: conflicts,
      };
    });
    setRxItems(copied);
    if (!notes.diagnosis) setNotes((n) => ({ ...n, diagnosis: res.data!.diagnosis }));
    toast.success('Copied previous Rx', `${copied.length} medicines loaded from last visit.`);
  };

  const hasUnresolvedConflict = rxItems.some(
    (item) => item.conflictAllergies.length > 0 && !item.allergyOverrideNote?.trim()
  );

  const handleSignAndSend = async (openPrintAfter = false) => {
    if (!actor) return;
    if (hasUnresolvedConflict) {
      toast.error('Resolve allergy conflict', 'Add an override acknowledgment note or remove flagged medicine.');
      return;
    }
    if (!notes.diagnosis.trim()) {
      toast.error('Diagnosis required', 'Enter a working diagnosis before signing.');
      return;
    }
    setSigning(true);
    try {
      const res = await services.prescriptions.signAndSend(
        {
          encounterId: encounter.id,
          diagnosis: notes.diagnosis,
          generalAdvice: notes.advice,
          followUpDate: notes.followUpDate || undefined,
          notes,
          vitals,
          items: rxItems.map(({ tempId: _t, conflictAllergies: _c, ...rest }) => rest),
        },
        actor
      );
      notifyDataChanged();
      toast.success(
        rxItems.length > 0 ? 'Sent to Pharmacy!' : 'Visit ready to bill',
        `Token #${encounter.tokenNo} updated across all roles.`
      );
      if (openPrintAfter) setPrintRx(res.data);
      else navigate('/doctor/queue');
    } catch (err) {
      toast.error('Could not sign Rx', err instanceof Error ? err.message : undefined);
    } finally {
      setSigning(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Consultation — Token #${encounter.tokenNo}`}
        subtitle={`${patient.name} (${patient.uhid}) • ${patient.gender}, DOB ${patient.dob}`}
        badge={
          draftSavedAt ? (
            <Badge tone="success">
              <Save className="h-3 w-3" /> Draft saved {format(parseISO(draftSavedAt), 'HH:mm:ss')}
            </Badge>
          ) : undefined
        }
        actions={
          <Link to="/doctor/queue">
            <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
              Back to Queue
            </Button>
          </Link>
        }
      />

      {patient.allergies.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-card border border-status-danger/30 bg-status-danger-bg px-4 py-3 text-sm text-status-danger">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <span className="font-semibold">Recorded Allergies:</span>
          {patient.allergies.map((a) => (
            <span key={a} className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-status-danger border border-status-danger/20">
              {a}
            </span>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12 items-start">
        <div className="lg:col-span-3 space-y-4">
          <Card padding="sm" className="space-y-3">
            <h2 className="font-serif text-sm font-semibold text-ink">Patient Summary</h2>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between"><span className="text-ink-muted">Blood Group</span><span className="font-medium text-ink">{patient.bloodGroup ?? '—'}</span></div>
              <div className="flex justify-between"><span className="text-ink-muted">Phone</span><span className="font-medium text-ink tabular-nums">{patient.phone}</span></div>
            </div>
            {patient.chronicConditions.length > 0 && (
              <div className="border-t border-line pt-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted mb-1.5">Chronic Conditions</p>
                <div className="flex flex-wrap gap-1.5">
                  {patient.chronicConditions.map((c) => <Badge key={c} tone="warning">{c}</Badge>)}
                </div>
              </div>
            )}
          </Card>

          <Card padding="sm" className="space-y-3">
            <h2 className="font-serif text-sm font-semibold text-ink">Visit History</h2>
            {pastEncounters.length === 0 ? (
              <p className="text-xs text-ink-muted">First visit at MediNest.</p>
            ) : (
              <div className="space-y-2.5">
                {pastEncounters.slice(0, 4).map((pe) => (
                  <div key={pe.id} className="rounded-control bg-canvas p-2.5 text-xs">
                    <div className="font-medium text-ink">{pe.notes?.diagnosis || pe.reason}</div>
                    <div className="mt-0.5 text-[11px] text-ink-muted tabular-nums">{pe.scheduledDate}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="lg:col-span-6 space-y-4">
          <Card className="space-y-4">
            <h2 className="font-serif text-base font-semibold text-ink">Clinical Notes (SOAP)</h2>
            <FormField label="Chief Complaint">
              <Input value={notes.chiefComplaint} onChange={(e) => setNotes((n) => ({ ...n, chiefComplaint: e.target.value }))} />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="History of Present Illness">
                <Textarea rows={2} value={notes.history} onChange={(e) => setNotes((n) => ({ ...n, history: e.target.value }))} />
              </FormField>
              <FormField label="Examination Findings">
                <Textarea rows={2} value={notes.examination} onChange={(e) => setNotes((n) => ({ ...n, examination: e.target.value }))} />
              </FormField>
            </div>
            <FormField label="Working Diagnosis" required>
              <Input value={notes.diagnosis} onChange={(e) => setNotes((n) => ({ ...n, diagnosis: e.target.value }))} placeholder="e.g. Acute viral pharyngitis" />
            </FormField>
            <FormField label="Lifestyle / General Advice">
              <Textarea rows={2} value={notes.advice} onChange={(e) => setNotes((n) => ({ ...n, advice: e.target.value }))} placeholder="Hydration, rest, warning signs..." />
            </FormField>
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-base font-semibold text-ink">℞ Prescription Builder</h2>
              <Button size="sm" variant="outline" leftIcon={<Copy className="h-3.5 w-3.5" />} onClick={repeatLastRx}>
                Repeat Last Rx
              </Button>
            </div>

            <Combobox
              options={medOptions}
              onSelect={(opt) => addMedicine(opt.id)}
              placeholder="Search medicine by name or generic (arrow keys + Enter)..."
            />

            {rxItems.length === 0 ? (
              <p className="rounded-control border border-dashed border-line-strong py-6 text-center text-xs text-ink-muted">
                No medicines added yet. Search above or click Repeat Last Rx.
              </p>
            ) : (
              <div className="space-y-3">
                {rxItems.map((item) => {
                  const hasConflict = item.conflictAllergies.length > 0;
                  return (
                    <div
                      key={item.tempId}
                      className={`rounded-card border p-3.5 space-y-2.5 ${
                        hasConflict ? 'border-status-danger/50 bg-status-danger-bg/40' : 'border-line bg-canvas/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-medium text-sm text-ink">{item.medicineName}</div>
                          <div className="text-[11px] text-ink-muted tabular-nums">
                            {formatDosagePattern(item)} • {TIMING_LABEL[item.timing]} • Qty: {item.prescribedQty}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setRxItems((prev) => prev.filter((x) => x.tempId !== item.tempId))}
                          className="rounded p-1 text-ink-muted hover:text-status-danger"
                          aria-label={`Remove ${item.medicineName}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-5 gap-2">
                        <FormField label="M"><Input type="number" min={0} max={4} value={item.morning} onChange={(e) => updateRxItem(item.tempId, { morning: Number(e.target.value) })} className="h-8 text-xs tabular-nums" /></FormField>
                        <FormField label="A"><Input type="number" min={0} max={4} value={item.afternoon} onChange={(e) => updateRxItem(item.tempId, { afternoon: Number(e.target.value) })} className="h-8 text-xs tabular-nums" /></FormField>
                        <FormField label="N"><Input type="number" min={0} max={4} value={item.night} onChange={(e) => updateRxItem(item.tempId, { night: Number(e.target.value) })} className="h-8 text-xs tabular-nums" /></FormField>
                        <FormField label="Days"><Input type="number" min={1} max={90} value={item.durationDays} onChange={(e) => updateRxItem(item.tempId, { durationDays: Number(e.target.value) })} className="h-8 text-xs tabular-nums" /></FormField>
                        <FormField label="Timing">
                          <Select
                            className="h-8 text-xs"
                            value={item.timing}
                            onChange={(e) => updateRxItem(item.tempId, { timing: e.target.value as PrescriptionItem['timing'] })}
                            options={[
                              { value: 'after_food', label: 'After' },
                              { value: 'before_food', label: 'Before' },
                              { value: 'with_food', label: 'With' },
                              { value: 'sos', label: 'SOS' },
                            ]}
                          />
                        </FormField>
                      </div>

                      {hasConflict && (
                        <div className="rounded-control border border-status-danger/30 bg-white p-2.5 text-xs space-y-1.5">
                          <div className="flex items-center gap-1.5 font-semibold text-status-danger">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Allergy Alert: matches {item.conflictAllergies.join(', ')}
                          </div>
                          <Input
                            className="h-8 text-xs"
                            placeholder="Required: enter clinician override reason to proceed"
                            value={item.allergyOverrideNote ?? ''}
                            onChange={(e) => updateRxItem(item.tempId, { allergyOverrideNote: e.target.value })}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        <div className="lg:col-span-3 lg:sticky lg:top-20 space-y-4">
          <Card padding="sm" className="space-y-3">
            <h2 className="font-serif text-sm font-semibold text-ink">Vitals</h2>
            <div className="grid grid-cols-2 gap-2.5 tabular-nums">
              <FormField label="BP Sys"><Input type="number" placeholder="120" value={vitals.bpSystolic ?? ''} onChange={(e) => setVitals((v) => ({ ...v, bpSystolic: e.target.value ? Number(e.target.value) : undefined }))} className="h-9" /></FormField>
              <FormField label="BP Dia"><Input type="number" placeholder="80" value={vitals.bpDiastolic ?? ''} onChange={(e) => setVitals((v) => ({ ...v, bpDiastolic: e.target.value ? Number(e.target.value) : undefined }))} className="h-9" /></FormField>
              <FormField label="Pulse"><Input type="number" placeholder="76" value={vitals.pulseBpm ?? ''} onChange={(e) => setVitals((v) => ({ ...v, pulseBpm: e.target.value ? Number(e.target.value) : undefined }))} className="h-9" /></FormField>
              <FormField label="Temp (°F)"><Input type="number" step="0.1" placeholder="98.6" value={vitals.tempF ?? ''} onChange={(e) => setVitals((v) => ({ ...v, tempF: e.target.value ? Number(e.target.value) : undefined }))} className="h-9" /></FormField>
              <FormField label="SpO2 (%)"><Input type="number" placeholder="98" value={vitals.spo2 ?? ''} onChange={(e) => setVitals((v) => ({ ...v, spo2: e.target.value ? Number(e.target.value) : undefined }))} className="h-9" /></FormField>
              <FormField label="Wt (kg)"><Input type="number" placeholder="68" value={vitals.weightKg ?? ''} onChange={(e) => setVitals((v) => ({ ...v, weightKg: e.target.value ? Number(e.target.value) : undefined }))} className="h-9" /></FormField>
            </div>
            <FormField label="Follow-up Date">
              <Input type="date" value={notes.followUpDate ?? ''} onChange={(e) => setNotes((n) => ({ ...n, followUpDate: e.target.value }))} className="h-9" />
            </FormField>
          </Card>

          <Card padding="sm" className="space-y-2.5 bg-surface">
            <Button
              className="w-full"
              loading={signing}
              leftIcon={<Send className="h-4 w-4" />}
              onClick={() => handleSignAndSend(false)}
            >
              Sign &amp; Send to Pharmacy
            </Button>
            <Button
              variant="secondary"
              className="w-full"
              loading={signing}
              leftIcon={<Printer className="h-4 w-4" />}
              onClick={() => handleSignAndSend(true)}
            >
              Save &amp; Print Rx
            </Button>
            <p className="flex items-center gap-1 text-[11px] text-ink-muted">
              <CheckCircle2 className="h-3.5 w-3.5 text-status-success" />
              Auto-saves draft while you type.
            </p>
          </Card>
        </div>
      </div>

      <Modal
        open={Boolean(printRx)}
        onClose={() => { setPrintRx(null); navigate('/doctor/queue'); }}
        title="Prescription Signed & Ready to Print"
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => { setPrintRx(null); navigate('/doctor/queue'); }}>Done</Button>
            <Button onClick={() => window.print()} leftIcon={<Printer className="h-4 w-4" />}>Print A4</Button>
          </>
        }
      >
        {printRx && <PrescriptionPrintSheet prescription={printRx} patient={patient} encounter={encounter} />}
      </Modal>
    </div>
  );
};
