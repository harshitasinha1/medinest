import { format } from 'date-fns';
import { ENV } from '@/config/env';
import type { UserRole } from '@/config/permissions';
import { buildBillLineItem, calculateBillTotals } from '@/domain/billing';
import { daysUntilExpiry } from '@/domain/fefo';
import { canTransitionEncounter, estimateWaitMinutes, sortQueueEncounters } from '@/domain/queue';
import { ApiError, type ApiListResponse, type ListQueryParams } from '@/types/api';
import type {
  AuditAction,
  AuditLogEntry,
  AuthSession,
  Bill,
  Encounter,
  Medicine,
  MedicineBatch,
  Patient,
  Prescription,
} from '@/types/models';
import type { MediNestServices, ServiceActor } from '@/services/contracts';
import { getDb, persistDb, resetDb, uid } from './store';

async function simulateNetwork(): Promise<void> {
  if (ENV.mockLatencyMs > 0) {
    await new Promise((r) => setTimeout(r, ENV.mockLatencyMs));
  }
  if (ENV.mockErrorRate > 0 && Math.random() < ENV.mockErrorRate) {
    throw new ApiError(503, 'MOCK_TRANSIENT_ERROR', 'Simulated transient network error. Please retry.');
  }
}

function paginate<T>(items: T[], params?: ListQueryParams): ApiListResponse<T> {
  const page = Math.max(1, params?.page ?? 1);
  const limit = Math.max(1, params?.limit ?? 100);
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit;
  return {
    data: items.slice(start, start + limit),
    meta: { page, limit, total, totalPages },
  };
}

function logAudit(
  actor: ServiceActor,
  action: AuditAction,
  entityType: AuditLogEntry['entityType'],
  entityId: string,
  summary: string,
  meta?: AuditLogEntry['meta']
): void {
  const db = getDb();
  db.auditLogs.unshift({
    id: uid('aud'),
    action,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    entityType,
    entityId,
    summary,
    meta,
    createdAt: new Date().toISOString(),
  });
}

function makeSession(role: UserRole, email?: string): AuthSession {
  const db = getDb();
  const user =
    (email ? db.users.find((u) => u.email.toLowerCase() === email.toLowerCase() && u.active) : undefined) ??
    db.users.find((u) => u.role === role && u.active);
  if (!user) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Account not found or inactive.');
  }
  return {
    accessToken: `mock-jwt-${user.id}-${Date.now()}`,
    user,
    expiresAt: new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
  };
}

function consultationFeeFor(visitType: Encounter['visitType']): number {
  const s = getDb().settings;
  if (visitType === 'follow_up') return s.followUpFee;
  if (visitType === 'priority') return s.priorityFee;
  return s.newConsultationFee;
}

export const mockServices: MediNestServices = {
  auth: {
    async login(email, password) {
      await simulateNetwork();
      if (!password || password.length < 4) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }
      const db = getDb();
      const user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase() && u.active);
      if (!user) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'No active account matches that email.');
      }
      return { data: makeSession(user.role, user.email) };
    },
    async register(input) {
      await simulateNetwork();
      const db = getDb();
      if (db.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) {
        throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
      }
      const now = new Date().toISOString();
      const patient: Patient = {
        id: uid('pat'),
        uhid: `MN-${1001 + db.patients.length}`,
        name: input.name,
        phone: input.phone,
        email: input.email,
        gender: input.gender,
        dob: input.dob,
        allergies: [],
        chronicConditions: [],
        createdAt: now,
        updatedAt: now,
      };
      db.patients.push(patient);
      const user = {
        id: uid('usr'),
        email: input.email.toLowerCase(),
        name: input.name,
        role: 'patient' as const,
        phone: input.phone,
        active: true,
        linkedPatientId: patient.id,
        createdAt: now,
      };
      db.users.push(user);
      persistDb();
      return { data: makeSession('patient', user.email) };
    },
    async me() {
      await simulateNetwork();
      const db = getDb();
      const raw = localStorage.getItem('medinest_auth_session_v1');
      if (!raw) throw new ApiError(401, 'UNAUTHORIZED', 'Not signed in.');
      const parsed = JSON.parse(raw) as AuthSession;
      const user = db.users.find((u) => u.id === parsed.user.id && u.active);
      if (!user) throw new ApiError(401, 'ACCOUNT_INACTIVE', 'Account is inactive.');
      return { data: { ...user } };
    },
    async changePassword() {
      await simulateNetwork();
      return { data: { changed: true } };
    },
    async switchDemoRole(role) {
      await simulateNetwork();
      return { data: makeSession(role) };
    },
    async logout() {
      await simulateNetwork();
    },
    async listStaff() {
      await simulateNetwork();
      const db = getDb();
      return paginate(db.users.filter((u) => u.role !== 'patient'));
    },
    async createStaff(input) {
      await simulateNetwork();
      const db = getDb();
      if (db.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) {
        throw new ApiError(409, 'EMAIL_TAKEN', 'Staff email is already registered.');
      }
      const staff = {
        id: uid('usr'),
        email: input.email.toLowerCase(),
        name: input.name,
        role: input.role,
        phone: input.phone,
        credentials: input.credentials,
        specialization: input.specialization,
        active: true,
        createdAt: new Date().toISOString(),
      };
      db.users.unshift(staff);
      persistDb();
      return { data: { ...staff } };
    },
    async toggleStaffActive(userId) {
      await simulateNetwork();
      const db = getDb();
      const user = db.users.find((u) => u.id === userId);
      if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'Staff member not found.');
      user.active = !user.active;
      persistDb();
      return { data: { ...user } };
    },
  },

  clinic: {
    async getSettings() {
      await simulateNetwork();
      return { data: { ...getDb().settings } };
    },
    async updateSettings(patch) {
      await simulateNetwork();
      const db = getDb();
      db.settings = { ...db.settings, ...patch };
      persistDb();
      return { data: { ...db.settings } };
    },
    async getDoctorStatus() {
      await simulateNetwork();
      return { data: getDb().doctorStatus };
    },
    async setDoctorStatus(status, actor) {
      await simulateNetwork();
      const db = getDb();
      db.doctorStatus = status;
      logAudit(actor, 'doctor.status_changed', 'doctor', actor.id, `Doctor status set to ${status}`);
      persistDb();
      return { data: status };
    },
    async getPublicQueue() {
      await simulateNetwork();
      const db = getDb();
      const today = format(new Date(), 'yyyy-MM-dd');
      const active = sortQueueEncounters(
        db.encounters.filter(
          (e) =>
            e.scheduledDate === today &&
            ['in_consultation', 'waiting', 'checked_in', 'booked'].includes(e.status)
        )
      );
      const patMap = new Map(db.patients.map((p) => [p.id, p]));
      const entries = active.map((e) => {
        const name = patMap.get(e.patientId)?.name ?? 'Patient';
        const parts = name.trim().split(/\s+/);
        const displayName = parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
        return {
          id: e.id,
          tokenNo: e.tokenNo,
          displayName,
          status: e.status,
          priority: e.priority,
          slotTime: e.slotTime,
          estWaitMinutes: estimateWaitMinutes(e, active, db.doctorStatus, db.settings.avgMinutesPerPatient),
        };
      });
      return {
        data: {
          doctorStatus: db.doctorStatus,
          doctorName: db.settings.doctorName,
          doctorCredentials: db.settings.doctorCredentials,
          avgMinutesPerPatient: db.settings.avgMinutesPerPatient,
          current: entries.find((e) => e.status === 'in_consultation') ?? null,
          nextThree: entries.filter((e) => e.status !== 'in_consultation').slice(0, 3),
          waitingCount: entries.filter((e) => e.status !== 'in_consultation').length,
          totalActive: entries.length,
        },
      };
    },
    async resetDemoData() {
      await simulateNetwork();
      resetDb();
    },
  },

  patients: {
    async list(params) {
      await simulateNetwork();
      let list = [...getDb().patients];
      const q = params?.search?.trim().toLowerCase();
      if (q) {
        list = list.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.uhid.toLowerCase().includes(q) ||
            p.phone.toLowerCase().includes(q)
        );
      }
      list.sort((a, b) => a.name.localeCompare(b.name));
      return paginate(list, params);
    },
    async getById(id) {
      await simulateNetwork();
      const patient = getDb().patients.find((p) => p.id === id);
      if (!patient) throw new ApiError(404, 'PATIENT_NOT_FOUND', 'Patient not found.');
      return { data: { ...patient } };
    },
    async update(id, patch) {
      await simulateNetwork();
      const db = getDb();
      const idx = db.patients.findIndex((p) => p.id === id);
      if (idx === -1) throw new ApiError(404, 'PATIENT_NOT_FOUND', 'Patient not found.');
      const updated: Patient = {
        ...db.patients[idx],
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      db.patients[idx] = updated;
      persistDb();
      return { data: { ...updated } };
    },
  },

  encounters: {
    async list(params) {
      await simulateNetwork();
      let list = [...getDb().encounters];
      if (params?.date) list = list.filter((e) => e.scheduledDate === params.date);
      if (params?.patientId) list = list.filter((e) => e.patientId === params.patientId);
      if (params?.status) list = list.filter((e) => e.status === params.status);
      const q = params?.search?.trim().toLowerCase();
      if (q) {
        const patients = new Map(getDb().patients.map((p) => [p.id, p]));
        list = list.filter((e) => {
          const p = patients.get(e.patientId);
          return (
            String(e.tokenNo).includes(q) ||
            e.reason.toLowerCase().includes(q) ||
            p?.name.toLowerCase().includes(q) ||
            p?.uhid.toLowerCase().includes(q)
          );
        });
      }
      list.sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate) || a.tokenNo - b.tokenNo);
      return paginate(list, params);
    },
    async getById(id) {
      await simulateNetwork();
      const enc = getDb().encounters.find((e) => e.id === id);
      if (!enc) throw new ApiError(404, 'ENCOUNTER_NOT_FOUND', 'Visit record not found.');
      return { data: { ...enc } };
    },
    async getBookedSlots(date) {
      await simulateNetwork();
      return getDb()
        .encounters.filter(
          (e) => e.scheduledDate === date && e.status !== 'cancelled' && e.status !== 'no_show'
        )
        .map((e) => e.slotTime);
    },
    async book(input, actor) {
      await simulateNetwork();
      const db = getDb();
      const conflict = db.encounters.find(
        (e) =>
          e.scheduledDate === input.scheduledDate &&
          e.slotTime === input.slotTime &&
          e.status !== 'cancelled' &&
          e.status !== 'no_show'
      );
      if (conflict) {
        throw new ApiError(409, 'SLOT_TAKEN', 'That time slot was just booked. Please pick another slot.');
      }

      let patientId = input.patientId ?? '';
      if (input.patientMode === 'new' || !patientId) {
        const newPat: Patient = {
          id: uid('pat'),
          uhid: `MN-${1001 + db.patients.length}`,
          name: input.patientName?.trim() || 'New Patient',
          phone: input.phone?.trim() || '+91 98000 00000',
          gender: input.gender ?? 'female',
          dob: input.dob || '1992-01-01',
          allergies: [],
          chronicConditions: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        db.patients.push(newPat);
        patientId = newPat.id;
      }

      const now = new Date().toISOString();
      const enc: Encounter = {
        id: uid('enc'),
        tokenNo: db.nextTokenNo++,
        patientId,
        doctorId: 'usr-doc-1',
        visitType: input.visitType,
        status: 'booked',
        scheduledDate: input.scheduledDate,
        slotTime: input.slotTime,
        reason: input.reason,
        priority: input.visitType === 'priority',
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      db.encounters.push(enc);

      const patName = db.patients.find((p) => p.id === patientId)?.name ?? 'Patient';
      logAudit(
        actor ?? { id: patientId, name: patName, role: 'patient' },
        'encounter.created',
        'encounter',
        enc.id,
        `Booked Token #${enc.tokenNo} for ${patName} (${enc.scheduledDate} ${enc.slotTime})`
      );
      persistDb();
      return { data: { ...enc } };
    },
    async createWalkIn(input, actor) {
      await simulateNetwork();
      const db = getDb();
      let patientId = input.patientId;
      if (!patientId) {
        const newPat: Patient = {
          id: uid('pat'),
          uhid: `MN-${1001 + db.patients.length}`,
          name: input.patientName?.trim() || 'Walk-in Patient',
          phone: input.phone?.trim() || '+91 98000 00000',
          gender: input.gender ?? 'female',
          dob: '1990-01-01',
          allergies: [],
          chronicConditions: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        db.patients.push(newPat);
        patientId = newPat.id;
      }
      const now = new Date().toISOString();
      const enc: Encounter = {
        id: uid('enc'),
        tokenNo: db.nextTokenNo++,
        patientId,
        doctorId: 'usr-doc-1',
        visitType: input.priority ? 'priority' : 'walk_in',
        status: 'waiting',
        scheduledDate: format(new Date(), 'yyyy-MM-dd'),
        slotTime: format(new Date(), 'HH:mm'),
        reason: input.reason,
        priority: input.priority,
        version: 1,
        checkedInAt: now,
        createdAt: now,
        updatedAt: now,
      };
      db.encounters.push(enc);
      const patName = db.patients.find((p) => p.id === patientId)?.name ?? 'Patient';
      logAudit(
        actor,
        'encounter.created',
        'encounter',
        enc.id,
        `Created ${input.priority ? 'priority ' : ''}walk-in Token #${enc.tokenNo} for ${patName}`
      );
      persistDb();
      return { data: { ...enc } };
    },
    async transition(id, to, actor, note) {
      await simulateNetwork();
      const db = getDb();
      const enc = db.encounters.find((e) => e.id === id);
      if (!enc) throw new ApiError(404, 'ENCOUNTER_NOT_FOUND', 'Encounter not found.');
      if (!canTransitionEncounter(enc.status, to)) {
        throw new ApiError(
          422,
          'INVALID_TRANSITION',
          `Cannot move visit from "${enc.status}" to "${to}".`
        );
      }
      const prev = enc.status;
      const now = new Date().toISOString();
      enc.status = to;
      enc.version += 1;
      enc.updatedAt = now;
      if (to === 'checked_in' && !enc.checkedInAt) enc.checkedInAt = now;
      if (to === 'in_consultation' && !enc.startedAt) enc.startedAt = now;
      if (to === 'completed') enc.completedAt = now;

      logAudit(
        actor,
        'encounter.transition',
        'encounter',
        enc.id,
        `Token #${enc.tokenNo} moved ${prev} → ${to}${note ? ` (${note})` : ''}`
      );
      persistDb();
      return { data: { ...enc } };
    },
    async saveDraft(id, notes, vitals) {
      const db = getDb();
      const savedAt = new Date().toISOString();
      db.drafts[id] = { notes, vitals, savedAt };
      persistDb();
      return { savedAt };
    },
    async getDraft(id) {
      return getDb().drafts[id] ?? null;
    },
  },

  prescriptions: {
    async list(params) {
      await simulateNetwork();
      let list = [...getDb().prescriptions];
      if (params?.patientId) list = list.filter((r) => r.patientId === params.patientId);
      if (params?.status) list = list.filter((r) => r.status === params.status);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return paginate(list, params);
    },
    async getById(id) {
      await simulateNetwork();
      const rx = getDb().prescriptions.find((r) => r.id === id);
      if (!rx) throw new ApiError(404, 'RX_NOT_FOUND', 'Prescription not found.');
      return { data: { ...rx } };
    },
    async getLastForPatient(patientId) {
      await simulateNetwork();
      const list = getDb()
        .prescriptions.filter((r) => r.patientId === patientId && r.status !== 'draft')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { data: list[0] ? { ...list[0] } : null };
    },
    async signAndSend(input, actor) {
      await simulateNetwork();
      const db = getDb();
      const enc = db.encounters.find((e) => e.id === input.encounterId);
      if (!enc) throw new ApiError(404, 'ENCOUNTER_NOT_FOUND', 'Encounter not found.');
      const now = new Date().toISOString();

      const rx: Prescription = {
        id: uid('rx'),
        encounterId: enc.id,
        patientId: enc.patientId,
        doctorId: actor.id,
        status: 'signed',
        diagnosis: input.diagnosis || 'Clinical evaluation',
        generalAdvice: input.generalAdvice,
        followUpDate: input.followUpDate,
        items: input.items.map((item) => ({
          ...item,
          id: uid('rxi'),
          dispensedQty: 0,
        })),
        signedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      db.prescriptions.unshift(rx);

      enc.prescriptionId = rx.id;
      enc.notes = input.notes ?? enc.notes;
      enc.vitals = input.vitals ?? enc.vitals;
      enc.status = rx.items.length > 0 ? 'sent_to_pharmacy' : 'ready_to_bill';
      enc.version += 1;
      enc.updatedAt = now;
      delete db.drafts[enc.id];

      // Create consultation bill draft if none exists
      if (!enc.billId) {
        const fee = consultationFeeFor(enc.visitType);
        const line = buildBillLineItem({
          id: uid('bl'),
          kind: 'consultation',
          description:
            enc.visitType === 'follow_up'
              ? 'Follow-up Consultation'
              : enc.visitType === 'priority'
                ? 'Priority Consultation'
                : 'General Consultation',
          quantity: 1,
          unitPrice: fee,
          taxRate: 0,
        });
        const totals = calculateBillTotals([line], [], 0, false);
        const bill: Bill = {
          id: uid('bill'),
          invoiceNo: `INV-2026-${db.nextInvoiceSeq++}`,
          encounterId: enc.id,
          patientId: enc.patientId,
          items: [line],
          payments: [],
          discountAmount: 0,
          ...totals,
          version: 1,
          createdAt: now,
          updatedAt: now,
        };
        db.bills.unshift(bill);
        enc.billId = bill.id;
        logAudit(actor, 'bill.created', 'bill', bill.id, `Created ${bill.invoiceNo} (consultation fee)`);
      }

      const patName = db.patients.find((p) => p.id === enc.patientId)?.name ?? 'Patient';
      logAudit(
        actor,
        'prescription.signed',
        'prescription',
        rx.id,
        `Signed Rx (${rx.items.length} medicines) for ${patName} → ${enc.status}`
      );
      persistDb();
      return { data: { ...rx } };
    },
  },

  inventory: {
    async listMedicines(params) {
      await simulateNetwork();
      let list: Medicine[] = [...getDb().medicines];
      const q = params?.search?.trim().toLowerCase();
      if (q) {
        list = list.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.genericName.toLowerCase().includes(q) ||
            m.category.toLowerCase().includes(q)
        );
      }
      list.sort((a, b) => a.name.localeCompare(b.name));
      return paginate(list, params);
    },
    async addMedicine(input) {
      await simulateNetwork();
      const db = getDb();
      const med: Medicine = { ...input, id: uid('med'), active: true };
      db.medicines.unshift(med);
      persistDb();
      return { data: { ...med } };
    },
    async listBatches(medicineId) {
      await simulateNetwork();
      let list = [...getDb().batches];
      if (medicineId) list = list.filter((b) => b.medicineId === medicineId);
      list.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
      return paginate(list);
    },
    async addBatch(input, actor) {
      await simulateNetwork();
      const db = getDb();
      const now = new Date().toISOString();
      const batch: MedicineBatch = {
        ...input,
        id: uid('bat'),
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      db.batches.unshift(batch);
      const medName = db.medicines.find((m) => m.id === input.medicineId)?.name ?? 'Medicine';
      logAudit(
        actor,
        'stock.adjusted',
        'batch',
        batch.id,
        `Added batch ${batch.batchNumber} (+${batch.quantityOnHand}) for ${medName}`
      );
      persistDb();
      return { data: { ...batch } };
    },
    async adjustBatchQty(batchId, delta, reason, actor) {
      await simulateNetwork();
      const db = getDb();
      const batch = db.batches.find((b) => b.id === batchId);
      if (!batch) throw new ApiError(404, 'BATCH_NOT_FOUND', 'Batch not found.');
      const next = batch.quantityOnHand + delta;
      if (next < 0) {
        throw new ApiError(409, 'INSUFFICIENT_BATCH_STOCK', 'Quantity cannot drop below 0.');
      }
      batch.quantityOnHand = next;
      batch.version += 1;
      batch.updatedAt = new Date().toISOString();
      logAudit(
        actor,
        'stock.adjusted',
        'batch',
        batch.id,
        `Adjusted ${batch.batchNumber} by ${delta >= 0 ? `+${delta}` : delta} (${reason})`
      );
      persistDb();
      return { data: { ...batch } };
    },
  },

  dispense: {
    async dispensePrescription(prescriptionId, lines, actor) {
      await simulateNetwork();
      const db = getDb();
      const rx = db.prescriptions.find((r) => r.id === prescriptionId);
      if (!rx) throw new ApiError(404, 'RX_NOT_FOUND', 'Prescription not found.');
      const enc = db.encounters.find((e) => e.id === rx.encounterId);
      const now = new Date().toISOString();
      const taxRate = db.settings.pharmacyTaxRate;

      // Validate stock & expiry first (atomic simulation)
      for (const line of lines) {
        for (const alloc of line.allocations) {
          if (alloc.quantity <= 0) continue;
          const batch = db.batches.find((b) => b.id === alloc.batchId);
          if (!batch) throw new ApiError(404, 'BATCH_NOT_FOUND', 'Selected batch not found.');
          if (daysUntilExpiry(batch.expiryDate) < 0) {
            throw new ApiError(422, 'BATCH_EXPIRED', `Batch ${batch.batchNumber} is expired and cannot be dispensed.`);
          }
          if (batch.quantityOnHand < alloc.quantity) {
            throw new ApiError(
              409,
              'INSUFFICIENT_BATCH_STOCK',
              `Insufficient stock in batch ${batch.batchNumber} (available ${batch.quantityOnHand}).`
            );
          }
        }
      }

      // Ensure bill exists for encounter
      let bill = db.bills.find((b) => b.encounterId === rx.encounterId && b.status !== 'voided');
      if (!bill) {
        const fee = enc ? consultationFeeFor(enc.visitType) : db.settings.newConsultationFee;
        const consultLine = buildBillLineItem({
          id: uid('bl'),
          kind: 'consultation',
          description: 'General Consultation',
          quantity: 1,
          unitPrice: fee,
          taxRate: 0,
        });
        const totals = calculateBillTotals([consultLine], [], 0, false);
        bill = {
          id: uid('bill'),
          invoiceNo: `INV-2026-${db.nextInvoiceSeq++}`,
          encounterId: rx.encounterId,
          patientId: rx.patientId,
          items: [consultLine],
          payments: [],
          discountAmount: 0,
          ...totals,
          version: 1,
          createdAt: now,
          updatedAt: now,
        };
        db.bills.unshift(bill);
      }

      // Deduct batches & append bill line items
      for (const line of lines) {
        const rxItem = rx.items.find((i) => i.id === line.prescriptionItemId);
        if (!rxItem) continue;
        for (const alloc of line.allocations) {
          if (alloc.quantity <= 0) continue;
          const batch = db.batches.find((b) => b.id === alloc.batchId)!;
          batch.quantityOnHand -= alloc.quantity;
          batch.version += 1;
          batch.updatedAt = now;
          rxItem.dispensedQty += alloc.quantity;

          bill.items.push(
            buildBillLineItem({
              id: uid('bl'),
              kind: 'pharmacy',
              description: rxItem.medicineName,
              medicineId: rxItem.medicineId,
              batchNumber: batch.batchNumber,
              quantity: alloc.quantity,
              unitPrice: batch.unitPrice,
              taxRate,
            })
          );

          logAudit(
            actor,
            'batch.dispensed',
            'batch',
            batch.id,
            `Dispensed ${alloc.quantity}× ${rxItem.medicineName} (${batch.batchNumber})`
          );
        }
      }

      const allComplete = rx.items.every((i) => i.dispensedQty >= i.prescribedQty);
      const anyDispensed = rx.items.some((i) => i.dispensedQty > 0);
      rx.status = allComplete ? 'dispensed' : anyDispensed ? 'partially_dispensed' : rx.status;
      rx.updatedAt = now;

      const updatedTotals = calculateBillTotals(bill.items, bill.payments, bill.discountAmount, false);
      Object.assign(bill, updatedTotals, { version: bill.version + 1, updatedAt: now });

      if (enc) {
        enc.billId = bill.id;
        if (enc.status === 'sent_to_pharmacy') {
          enc.status = 'ready_to_bill';
          enc.version += 1;
          enc.updatedAt = now;
        }
      }

      persistDb();
      return { data: { prescription: { ...rx }, bill: { ...bill } } };
    },
  },

  billing: {
    async list(params) {
      await simulateNetwork();
      let list = [...getDb().bills];
      if (params?.patientId) list = list.filter((b) => b.patientId === params.patientId);
      if (params?.status) list = list.filter((b) => b.status === params.status);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return paginate(list, params);
    },
    async getById(id) {
      await simulateNetwork();
      const bill = getDb().bills.find((b) => b.id === id);
      if (!bill) throw new ApiError(404, 'BILL_NOT_FOUND', 'Bill not found.');
      return { data: { ...bill } };
    },
    async recordPayment(input, actor) {
      await simulateNetwork();
      const db = getDb();
      const bill = db.bills.find((b) => b.id === input.billId);
      if (!bill) throw new ApiError(404, 'BILL_NOT_FOUND', 'Bill not found.');
      if (bill.status === 'voided') {
        throw new ApiError(422, 'BILL_VOIDED', 'Cannot collect payment on a voided bill.');
      }

      const now = new Date().toISOString();
      if (input.discountAmount !== undefined && input.discountAmount >= 0) {
        bill.discountAmount = input.discountAmount;
        bill.discountReason = input.discountReason;
      }
      if (input.amount > 0) {
        bill.payments.push({
          id: uid('pay'),
          amount: input.amount,
          method: input.method,
          reference: input.reference,
          paidAt: now,
          recordedBy: actor.name,
        });
      }
      const totals = calculateBillTotals(bill.items, bill.payments, bill.discountAmount, false);
      Object.assign(bill, totals, { version: bill.version + 1, updatedAt: now });

      if (bill.status === 'paid') {
        const enc = db.encounters.find((e) => e.id === bill.encounterId);
        if (enc && enc.status === 'ready_to_bill') {
          enc.status = 'completed';
          enc.completedAt = now;
          enc.version += 1;
          enc.updatedAt = now;
        }
      }

      logAudit(
        actor,
        'bill.paid',
        'bill',
        bill.id,
        `Collected ₹${input.amount} via ${input.method.toUpperCase()} on ${bill.invoiceNo}`
      );
      persistDb();
      return { data: { ...bill } };
    },
    async voidBill(billId, reason, actor) {
      await simulateNetwork();
      const db = getDb();
      const bill = db.bills.find((b) => b.id === billId);
      if (!bill) throw new ApiError(404, 'BILL_NOT_FOUND', 'Bill not found.');
      const now = new Date().toISOString();
      bill.voidReason = reason;
      bill.voidedAt = now;
      const totals = calculateBillTotals(bill.items, bill.payments, bill.discountAmount, true);
      Object.assign(bill, totals, { version: bill.version + 1, updatedAt: now });
      logAudit(actor, 'bill.voided', 'bill', bill.id, `Voided ${bill.invoiceNo}: ${reason}`);
      persistDb();
      return { data: { ...bill } };
    },
  },

  audit: {
    async list(params) {
      await simulateNetwork();
      let list = [...getDb().auditLogs];
      const q = params?.search?.trim().toLowerCase();
      if (q) {
        list = list.filter(
          (a) =>
            a.action.toLowerCase().includes(q) ||
            a.actorName.toLowerCase().includes(q) ||
            a.summary.toLowerCase().includes(q)
        );
      }
      return paginate(list, params);
    },
  },
};
