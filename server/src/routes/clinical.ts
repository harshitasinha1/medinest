import crypto from 'node:crypto';
import { format } from 'date-fns';
import { Router } from 'express';
import { z } from 'zod';
import {
  BillModel,
  ClinicConfigModel,
  ConsultationDraftModel,
  EncounterModel,
  MedicineModel,
  PatientModel,
  PrescriptionModel,
  UserModel,
  nextSeq,
  recordAudit,
} from '../db/models.js';
import {
  canTransitionEncounter,
  computeBillTotals,
  computeLineAmounts,
  findAllergyConflicts,
  type EncounterStatus,
} from '../domain/clinic.js';
import { optionalAuth, requireAuth, requirePermission, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { idempotencyMiddleware } from '../middleware/idempotency.js';
import { AppError, buildPagination, listEnvelope } from '../utils/http.js';

export const clinicalRouter = Router();

/* ---------------- Patients ---------------- */
clinicalRouter.get(
  '/patients',
  requireAuth,
  requireRole('doctor', 'pharmacy', 'admin'),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = buildPagination(req.query.page, req.query.limit, 200);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const filter = search
      ? {
          $or: [
            { name: { $regex: search, $options: 'i' } },
            { uhid: { $regex: search, $options: 'i' } },
            { phone: { $regex: search, $options: 'i' } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      PatientModel.find(filter).sort({ name: 1 }).skip(skip).limit(limit),
      PatientModel.countDocuments(filter),
    ]);
    res.json(listEnvelope(items.map((p) => p.toJSON()), page, limit, total));
  })
);

clinicalRouter.get(
  '/patients/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.user!.role === 'patient' && req.user!.linkedPatientId !== req.params.id) {
      throw new AppError(403, 'FORBIDDEN', 'Patients can only view their own profile.');
    }
    const patient = await PatientModel.findById(req.params.id);
    if (!patient) throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient not found.');
    res.json({ data: patient.toJSON() });
  })
);

const updatePatientBody = z.object({
  name: z.string().min(2).optional(),
  phone: z.string().min(8).optional(),
  email: z.string().email().optional().or(z.literal('')),
  bloodGroup: z.string().optional(),
  allergies: z.array(z.string()).optional(),
  chronicConditions: z.array(z.string()).optional(),
  emergencyContact: z.string().optional(),
  address: z.string().optional(),
});

clinicalRouter.patch(
  '/patients/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.user!.role === 'patient' && req.user!.linkedPatientId !== req.params.id) {
      throw new AppError(403, 'FORBIDDEN', 'You can only update your own profile.');
    }
    if (req.user!.role === 'pharmacy') {
      throw new AppError(403, 'FORBIDDEN', 'Pharmacy role cannot modify patient clinical profiles.');
    }
    const patch = updatePatientBody.parse(req.body);
    const patient = await PatientModel.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true });
    if (!patient) throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient not found.');
    res.json({ data: patient.toJSON() });
  })
);

/* ---------------- Appointments & Encounters ---------------- */
clinicalRouter.get(
  '/appointments/booked-slots',
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : format(new Date(), 'yyyy-MM-dd');
    const booked = await EncounterModel.find({
      scheduledDate: date,
      status: { $nin: ['cancelled', 'no_show'] },
    })
      .select('slotTime -_id')
      .lean();
    res.json({ data: booked.map((b) => b.slotTime) });
  })
);

const bookBody = z.object({
  patientMode: z.enum(['existing', 'new']),
  patientId: z.string().optional(),
  patientName: z.string().optional(),
  phone: z.string().optional(),
  gender: z.enum(['female', 'male', 'other']).optional(),
  dob: z.string().optional(),
  visitType: z.enum(['new', 'follow_up', 'priority']),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slotTime: z.string().regex(/^\d{2}:\d{2}$/),
  reason: z.string().min(3),
});

clinicalRouter.post(
  '/appointments',
  optionalAuth,
  idempotencyMiddleware,
  asyncHandler(async (req, res) => {
    const input = bookBody.parse(req.body);

    const existing = await EncounterModel.findOne({
      scheduledDate: input.scheduledDate,
      slotTime: input.slotTime,
      visitType: { $in: ['new', 'follow_up', 'priority'] },
      status: { $nin: ['cancelled', 'no_show'] },
    });
    if (existing) {
      throw new AppError(409, 'SLOT_TAKEN', 'That time slot was just booked. Please pick another slot.');
    }

    let patientId = input.patientId ?? '';
    let patientName = input.patientName?.trim() || 'Patient';
    if (input.patientMode === 'new' || !patientId) {
      if (!input.patientName?.trim() || !input.phone?.trim()) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Name and phone are required for new patients.');
      }
      const uhidSeq = await nextSeq('uhid', 1001);
      const created = await PatientModel.create({
        uhid: `MN-${uhidSeq}`,
        name: input.patientName.trim(),
        phone: input.phone.trim(),
        gender: input.gender ?? 'female',
        dob: input.dob || '1992-01-01',
        allergies: [],
        chronicConditions: [],
      });
      patientId = String(created._id);
      patientName = created.name;
    } else {
      const p = await PatientModel.findById(patientId);
      if (!p) throw new AppError(404, 'PATIENT_NOT_FOUND', 'Selected patient record not found.');
      patientName = p.name;
    }

    const doctor = await UserModel.findOne({ role: 'doctor', active: true });
    if (!doctor) throw new AppError(500, 'NO_DOCTOR_CONFIGURED', 'No active doctor account found.');

    const tokenNo = await nextSeq(`token:${input.scheduledDate}`, 1);
    const enc = await EncounterModel.create({
      tokenNo,
      patientId,
      doctorId: String(doctor._id),
      visitType: input.visitType,
      status: 'booked',
      scheduledDate: input.scheduledDate,
      slotTime: input.slotTime,
      reason: input.reason,
      priority: input.visitType === 'priority',
      version: 1,
    });

    await recordAudit(
      req.user ?? { id: patientId, name: patientName, role: 'patient' },
      'encounter.created',
      'encounter',
      String(enc._id),
      `Booked Token #${enc.tokenNo} for ${patientName} (${input.scheduledDate} ${input.slotTime})`
    );
    res.status(201).json({ data: enc.toJSON() });
  })
);

clinicalRouter.get(
  '/encounters',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = buildPagination(req.query.page, req.query.limit, 200);
    const filter: Record<string, unknown> = {};
    if (req.user!.role === 'patient') {
      filter.patientId = req.user!.linkedPatientId ?? '__none__';
    } else if (typeof req.query.patientId === 'string') {
      filter.patientId = req.query.patientId;
    }
    if (typeof req.query.date === 'string' && req.query.date) filter.scheduledDate = req.query.date;
    if (typeof req.query.status === 'string' && req.query.status) filter.status = req.query.status;

    const [items, total] = await Promise.all([
      EncounterModel.find(filter).sort({ scheduledDate: -1, tokenNo: 1 }).skip(skip).limit(limit),
      EncounterModel.countDocuments(filter),
    ]);
    res.json(listEnvelope(items.map((e) => e.toJSON()), page, limit, total));
  })
);

clinicalRouter.get(
  '/encounters/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const enc = await EncounterModel.findById(req.params.id);
    if (!enc) throw new AppError(404, 'ENCOUNTER_NOT_FOUND', 'Visit record not found.');
    if (req.user!.role === 'patient' && enc.patientId !== req.user!.linkedPatientId) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot view another patient visit.');
    }
    res.json({ data: enc.toJSON() });
  })
);

const walkInBody = z.object({
  patientId: z.string().optional(),
  patientName: z.string().optional(),
  phone: z.string().optional(),
  gender: z.enum(['female', 'male', 'other']).optional(),
  reason: z.string().min(2),
  priority: z.boolean().default(false),
});

clinicalRouter.post(
  '/encounters/walk-in',
  requireAuth,
  requirePermission('encounter:create_walkin'),
  idempotencyMiddleware,
  asyncHandler(async (req, res) => {
    const input = walkInBody.parse(req.body);
    let patientId = input.patientId ?? '';
    let patientName = input.patientName?.trim() || 'Walk-in Patient';
    if (!patientId) {
      const uhidSeq = await nextSeq('uhid', 1001);
      const p = await PatientModel.create({
        uhid: `MN-${uhidSeq}`,
        name: patientName,
        phone: input.phone?.trim() || '+91 00000 00000',
        gender: input.gender ?? 'female',
        dob: '1990-01-01',
        allergies: [],
        chronicConditions: [],
      });
      patientId = String(p._id);
    }

    const today = format(new Date(), 'yyyy-MM-dd');
    const now = new Date().toISOString();
    const doctor = await UserModel.findOne({ role: 'doctor', active: true });
    const tokenNo = await nextSeq(`token:${today}`, 1);

    const enc = await EncounterModel.create({
      tokenNo,
      patientId,
      doctorId: doctor ? String(doctor._id) : req.user!.id,
      visitType: input.priority ? 'priority' : 'walk_in',
      status: 'waiting',
      scheduledDate: today,
      slotTime: format(new Date(), 'HH:mm'),
      reason: input.reason,
      priority: input.priority,
      checkedInAt: now,
      version: 1,
    });

    await recordAudit(
      req.user!,
      'encounter.created',
      'encounter',
      String(enc._id),
      `Created ${input.priority ? 'priority ' : ''}walk-in Token #${enc.tokenNo}`
    );
    res.status(201).json({ data: enc.toJSON() });
  })
);

clinicalRouter.post(
  '/encounters/:id/transition',
  requireAuth,
  requirePermission('encounter:transition'),
  asyncHandler(async (req, res) => {
    const { to, note } = z
      .object({
        to: z.enum([
          'booked',
          'checked_in',
          'waiting',
          'in_consultation',
          'sent_to_pharmacy',
          'ready_to_bill',
          'completed',
          'no_show',
          'cancelled',
        ]),
        note: z.string().optional(),
      })
      .parse(req.body);

    const enc = await EncounterModel.findById(req.params.id);
    if (!enc) throw new AppError(404, 'ENCOUNTER_NOT_FOUND', 'Encounter not found.');
    if (!canTransitionEncounter(enc.status as EncounterStatus, to)) {
      throw new AppError(422, 'INVALID_TRANSITION', `Cannot transition visit from "${enc.status}" to "${to}".`);
    }

    const prev = enc.status;
    const now = new Date().toISOString();
    enc.status = to;
    enc.version += 1;
    if (to === 'checked_in' && !enc.checkedInAt) enc.checkedInAt = now;
    if (to === 'in_consultation' && !enc.startedAt) enc.startedAt = now;
    if (to === 'completed') enc.completedAt = now;
    await enc.save();

    await recordAudit(
      req.user!,
      'encounter.transition',
      'encounter',
      String(enc._id),
      `Token #${enc.tokenNo} moved ${prev} → ${to}${note ? ` (${note})` : ''}`
    );
    res.json({ data: enc.toJSON() });
  })
);

/* ---------------- Auto-saved Consultation Draft ---------------- */
clinicalRouter.put(
  '/encounters/:id/draft',
  requireAuth,
  requirePermission('consultation:write'),
  asyncHandler(async (req, res) => {
    const savedAt = new Date().toISOString();
    await ConsultationDraftModel.findOneAndUpdate(
      { encounterId: req.params.id },
      { $set: { notes: req.body.notes, vitals: req.body.vitals, savedAt } },
      { upsert: true, new: true }
    );
    res.json({ savedAt });
  })
);

clinicalRouter.get(
  '/encounters/:id/draft',
  requireAuth,
  requirePermission('consultation:write'),
  asyncHandler(async (req, res) => {
    const draft = await ConsultationDraftModel.findOne({ encounterId: req.params.id });
    res.json(draft ? { notes: draft.notes, vitals: draft.vitals, savedAt: draft.savedAt } : null);
  })
);

/* ---------------- Prescriptions ---------------- */
clinicalRouter.get(
  '/prescriptions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = buildPagination(req.query.page, req.query.limit, 200);
    const filter: Record<string, unknown> = {};
    if (req.user!.role === 'patient') filter.patientId = req.user!.linkedPatientId ?? '__none__';
    else if (typeof req.query.patientId === 'string') filter.patientId = req.query.patientId;
    if (typeof req.query.status === 'string') filter.status = req.query.status;

    const [items, total] = await Promise.all([
      PrescriptionModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      PrescriptionModel.countDocuments(filter),
    ]);
    res.json(listEnvelope(items.map((r) => r.toJSON()), page, limit, total));
  })
);

clinicalRouter.get(
  '/prescriptions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const rx = await PrescriptionModel.findById(req.params.id);
    if (!rx) throw new AppError(404, 'RX_NOT_FOUND', 'Prescription not found.');
    if (req.user!.role === 'patient' && rx.patientId !== req.user!.linkedPatientId) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot view another patient prescription.');
    }
    res.json({ data: rx.toJSON() });
  })
);

clinicalRouter.get(
  '/patients/:id/last-prescription',
  requireAuth,
  requireRole('doctor', 'admin'),
  asyncHandler(async (req, res) => {
    const rx = await PrescriptionModel.findOne({ patientId: req.params.id, status: { $ne: 'draft' } }).sort({
      createdAt: -1,
    });
    res.json({ data: rx ? rx.toJSON() : null });
  })
);

const signRxBody = z.object({
  encounterId: z.string().min(1),
  diagnosis: z.string().min(2),
  generalAdvice: z.string().optional(),
  followUpDate: z.string().optional(),
  notes: z.record(z.unknown()).optional(),
  vitals: z.record(z.unknown()).optional(),
  items: z.array(
    z.object({
      medicineId: z.string().min(1),
      medicineName: z.string().min(1),
      morning: z.number().min(0),
      afternoon: z.number().min(0),
      night: z.number().min(0),
      timing: z.enum(['before_food', 'after_food', 'with_food', 'sos']),
      durationDays: z.number().int().min(1),
      prescribedQty: z.number().int().min(1),
      instructions: z.string().optional(),
      allergyOverrideNote: z.string().optional(),
    })
  ),
});

clinicalRouter.post(
  '/prescriptions/sign',
  requireAuth,
  requirePermission('prescription:sign'),
  idempotencyMiddleware,
  asyncHandler(async (req, res) => {
    const input = signRxBody.parse(req.body);
    const enc = await EncounterModel.findById(input.encounterId);
    if (!enc) throw new AppError(404, 'ENCOUNTER_NOT_FOUND', 'Encounter not found.');
    const patient = await PatientModel.findById(enc.patientId);
    if (!patient) throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient not found.');

    // Server-side drug-allergy safety gate
    for (const item of input.items) {
      const med = await MedicineModel.findById(item.medicineId).lean();
      if (!med) throw new AppError(404, 'MEDICINE_NOT_FOUND', `Medicine not found: ${item.medicineName}`);
      const conflicts = findAllergyConflicts(med, patient.allergies);
      if (conflicts.length > 0 && !item.allergyOverrideNote?.trim()) {
        throw new AppError(
          422,
          'ALLERGY_CONFLICT',
          `${med.name} conflicts with recorded patient allergy (${conflicts.join(', ')}). Clinician override note required.`
        );
      }
    }

    const now = new Date().toISOString();
    const rx = await PrescriptionModel.create({
      encounterId: String(enc._id),
      patientId: enc.patientId,
      doctorId: req.user!.id,
      status: 'signed',
      diagnosis: input.diagnosis,
      generalAdvice: input.generalAdvice,
      followUpDate: input.followUpDate,
      items: input.items.map((item) => ({
        ...item,
        id: `rxi-${crypto.randomUUID().slice(0, 8)}`,
        dispensedQty: 0,
      })),
      signedAt: now,
    });

    enc.prescriptionId = String(rx._id);
    if (input.notes) enc.set('notes', input.notes);
    if (input.vitals) enc.set('vitals', input.vitals);
    enc.status = input.items.length > 0 ? 'sent_to_pharmacy' : 'ready_to_bill';
    enc.version += 1;

    // Auto-create consultation bill if not present (fee computed from server ClinicConfig)
    if (!enc.billId) {
      const cfg = (await ClinicConfigModel.findById('singleton')) ?? {
        newConsultationFee: 600,
        followUpFee: 350,
        priorityFee: 800,
      };
      const fee =
        enc.visitType === 'follow_up'
          ? cfg.followUpFee
          : enc.visitType === 'priority'
            ? cfg.priorityFee
            : cfg.newConsultationFee;
      const calc = computeLineAmounts(1, fee, 0);
      const line = {
        id: `bl-${crypto.randomUUID().slice(0, 8)}`,
        kind: 'consultation' as const,
        description:
          enc.visitType === 'follow_up'
            ? 'Follow-up Consultation'
            : enc.visitType === 'priority'
              ? 'Priority Consultation'
              : 'General Consultation',
        ...calc,
      };
      const totals = computeBillTotals([line], [], 0, false);
      const seq = await nextSeq('invoice', 1001);
      const bill = await BillModel.create({
        invoiceNo: `INV-${new Date().getFullYear()}-${seq}`,
        encounterId: String(enc._id),
        patientId: enc.patientId,
        items: [line],
        payments: [],
        ...totals,
        version: 1,
      });
      enc.billId = String(bill._id);
      await recordAudit(req.user!, 'bill.created', 'bill', String(bill._id), `Created ${bill.invoiceNo}`);
    }

    await enc.save();
    await ConsultationDraftModel.deleteOne({ encounterId: String(enc._id) });
    await recordAudit(
      req.user!,
      'prescription.signed',
      'prescription',
      String(rx._id),
      `Signed Rx (${input.items.length} medicines) for ${patient.name}`
    );
    res.status(201).json({ data: rx.toJSON() });
  })
);
