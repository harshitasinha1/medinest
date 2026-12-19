import mongoose, { Schema, type ClientSession } from 'mongoose';

const toJsonOptions = {
  virtuals: true,
  versionKey: false,
  transform: (_doc: unknown, ret: Record<string, unknown>) => {
    ret.id = String(ret._id);
    delete ret._id;
    delete ret.passwordHash;
    delete ret.refreshTokenHash;
    return ret;
  },
};

/* ---------------- Counter (atomic UHID, Token, Invoice sequences) ---------------- */
const counterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});
export const CounterModel = mongoose.model('Counter', counterSchema);

export async function nextSeq(key: string, startAt = 1, session?: ClientSession): Promise<number> {
  const existing = await CounterModel.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session }
  );
  if (existing.seq < startAt) {
    const bumped = await CounterModel.findOneAndUpdate(
      { _id: key, seq: { $lt: startAt } },
      { $set: { seq: startAt } },
      { new: true, session }
    );
    return bumped ? bumped.seq : existing.seq;
  }
  return existing.seq;
}

/* ---------------- User ---------------- */
const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ['patient', 'doctor', 'pharmacy', 'admin'], required: true, index: true },
    phone: { type: String, required: true, trim: true },
    active: { type: Boolean, default: true },
    linkedPatientId: { type: String, index: true },
    specialization: { type: String },
    credentials: { type: String },
    refreshTokenHash: { type: String, default: null },
  },
  { timestamps: true, toJSON: toJsonOptions }
);
export const UserModel = mongoose.model('User', userSchema);

/* ---------------- Patient ---------------- */
const patientSchema = new Schema(
  {
    uhid: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true, index: true },
    email: { type: String, lowercase: true, trim: true },
    gender: { type: String, enum: ['female', 'male', 'other'], required: true },
    dob: { type: String, required: true },
    bloodGroup: { type: String },
    allergies: { type: [String], default: [] },
    chronicConditions: { type: [String], default: [] },
    emergencyContact: { type: String },
    address: { type: String },
  },
  { timestamps: true, toJSON: toJsonOptions }
);
patientSchema.index({ name: 'text', phone: 'text', uhid: 'text' });
export const PatientModel = mongoose.model('Patient', patientSchema);

/* ---------------- Encounter ---------------- */
const vitalsSchema = new Schema(
  {
    bpSystolic: Number,
    bpDiastolic: Number,
    pulseBpm: Number,
    tempF: Number,
    spo2: Number,
    weightKg: Number,
    heightCm: Number,
  },
  { _id: false }
);

const clinicalNotesSchema = new Schema(
  {
    chiefComplaint: { type: String, default: '' },
    history: { type: String, default: '' },
    examination: { type: String, default: '' },
    diagnosis: { type: String, default: '' },
    advice: { type: String, default: '' },
    followUpDate: String,
  },
  { _id: false }
);

const encounterSchema = new Schema(
  {
    tokenNo: { type: Number, required: true },
    patientId: { type: String, required: true, index: true },
    doctorId: { type: String, required: true, index: true },
    visitType: { type: String, enum: ['new', 'follow_up', 'walk_in', 'priority'], required: true },
    status: {
      type: String,
      enum: [
        'booked',
        'checked_in',
        'waiting',
        'in_consultation',
        'sent_to_pharmacy',
        'ready_to_bill',
        'completed',
        'no_show',
        'cancelled',
      ],
      default: 'booked',
      index: true,
    },
    scheduledDate: { type: String, required: true, index: true }, // YYYY-MM-DD
    slotTime: { type: String, required: true }, // HH:mm
    reason: { type: String, required: true, trim: true },
    priority: { type: Boolean, default: false },
    vitals: vitalsSchema,
    notes: clinicalNotesSchema,
    prescriptionId: { type: String },
    billId: { type: String },
    version: { type: Number, default: 1 },
    checkedInAt: { type: String },
    startedAt: { type: String },
    completedAt: { type: String },
  },
  { timestamps: true, toJSON: toJsonOptions }
);
// Prevent double-booking of scheduled slots (walk-ins/cancelled/no_show excluded)
encounterSchema.index(
  { scheduledDate: 1, slotTime: 1 },
  {
    unique: true,
    partialFilterExpression: {
      visitType: { $in: ['new', 'follow_up', 'priority'] },
      status: { $nin: ['cancelled', 'no_show'] },
    },
  }
);
encounterSchema.index({ scheduledDate: 1, tokenNo: 1 });
export const EncounterModel = mongoose.model('Encounter', encounterSchema);

/* ---------------- Consultation Draft ---------------- */
const draftSchema = new Schema(
  {
    encounterId: { type: String, required: true, unique: true },
    notes: clinicalNotesSchema,
    vitals: vitalsSchema,
    savedAt: { type: String, required: true },
  },
  { toJSON: toJsonOptions }
);
export const ConsultationDraftModel = mongoose.model('ConsultationDraft', draftSchema);

/* ---------------- Medicine & Batch (FEFO) ---------------- */
const medicineSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    genericName: { type: String, required: true, trim: true, index: true },
    category: { type: String, required: true, trim: true },
    form: {
      type: String,
      enum: ['tablet', 'capsule', 'syrup', 'drops', 'injection', 'ointment'],
      required: true,
    },
    strength: { type: String, required: true },
    unit: { type: String, required: true },
    lowStockThreshold: { type: Number, default: 25 },
    allergyTags: { type: [String], default: [] },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, toJSON: toJsonOptions }
);
export const MedicineModel = mongoose.model('Medicine', medicineSchema);

const medicineBatchSchema = new Schema(
  {
    medicineId: { type: String, required: true, index: true },
    batchNumber: { type: String, required: true, trim: true },
    expiryDate: { type: String, required: true }, // YYYY-MM-DD
    unitPrice: { type: Number, required: true, min: 0 },
    costPrice: { type: Number, required: true, min: 0 },
    quantityOnHand: { type: Number, required: true, min: 0 },
    supplier: { type: String, required: true, trim: true },
    version: { type: Number, default: 1 },
  },
  { timestamps: true, toJSON: toJsonOptions }
);
medicineBatchSchema.index({ medicineId: 1, expiryDate: 1, quantityOnHand: 1 });
medicineBatchSchema.index({ medicineId: 1, batchNumber: 1 }, { unique: true });
export const MedicineBatchModel = mongoose.model('MedicineBatch', medicineBatchSchema);

/* ---------------- Prescription ---------------- */
const prescriptionItemSchema = new Schema(
  {
    id: { type: String, required: true },
    medicineId: { type: String, required: true },
    medicineName: { type: String, required: true },
    morning: { type: Number, default: 0 },
    afternoon: { type: Number, default: 0 },
    night: { type: Number, default: 0 },
    timing: { type: String, enum: ['before_food', 'after_food', 'with_food', 'sos'], required: true },
    durationDays: { type: Number, required: true, min: 1 },
    prescribedQty: { type: Number, required: true, min: 1 },
    dispensedQty: { type: Number, default: 0, min: 0 },
    instructions: String,
    allergyOverrideNote: String,
  },
  { _id: false }
);

const prescriptionSchema = new Schema(
  {
    encounterId: { type: String, required: true, index: true },
    patientId: { type: String, required: true, index: true },
    doctorId: { type: String, required: true },
    status: {
      type: String,
      enum: ['draft', 'signed', 'partially_dispensed', 'dispensed'],
      default: 'signed',
      index: true,
    },
    diagnosis: { type: String, required: true },
    items: { type: [prescriptionItemSchema], default: [] },
    generalAdvice: String,
    followUpDate: String,
    signedAt: String,
  },
  { timestamps: true, toJSON: toJsonOptions }
);
export const PrescriptionModel = mongoose.model('Prescription', prescriptionSchema);

/* ---------------- Bill ---------------- */
const billLineSchema = new Schema(
  {
    id: { type: String, required: true },
    kind: { type: String, enum: ['consultation', 'pharmacy'], required: true },
    description: { type: String, required: true },
    medicineId: String,
    batchNumber: String,
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, required: true, min: 0 },
    lineSubtotal: { type: Number, required: true },
    lineTax: { type: Number, required: true },
    lineTotal: { type: Number, required: true },
  },
  { _id: false }
);

const billPaymentSchema = new Schema(
  {
    id: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, enum: ['cash', 'upi', 'card', 'other'], required: true },
    reference: String,
    paidAt: { type: String, required: true },
    recordedBy: { type: String, required: true },
  },
  { _id: false }
);

const billSchema = new Schema(
  {
    invoiceNo: { type: String, required: true, unique: true, index: true },
    encounterId: { type: String, required: true, index: true },
    patientId: { type: String, required: true, index: true },
    status: { type: String, enum: ['unpaid', 'partial', 'paid', 'voided'], default: 'unpaid', index: true },
    items: { type: [billLineSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    discountReason: String,
    grandTotal: { type: Number, default: 0 },
    amountPaid: { type: Number, default: 0 },
    balanceDue: { type: Number, default: 0 },
    payments: { type: [billPaymentSchema], default: [] },
    voidReason: String,
    voidedAt: String,
    version: { type: Number, default: 1 },
  },
  { timestamps: true, toJSON: toJsonOptions }
);
export const BillModel = mongoose.model('Bill', billSchema);

/* ---------------- Audit Log (Append-Only) ---------------- */
const auditLogSchema = new Schema(
  {
    action: { type: String, required: true, index: true },
    actorId: { type: String, required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, enum: ['patient', 'doctor', 'pharmacy', 'admin'], required: true },
    entityType: { type: String, enum: ['encounter', 'prescription', 'batch', 'bill', 'doctor'], required: true },
    entityId: { type: String, required: true },
    summary: { type: String, required: true },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: toJsonOptions }
);
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ entityType: 1, entityId: 1 });
export const AuditLogModel = mongoose.model('AuditLog', auditLogSchema);

/* ---------------- Clinic Settings & Live Doctor Status ---------------- */
const clinicConfigSchema = new Schema(
  {
    _id: { type: String, default: 'singleton' },
    clinicName: { type: String, default: 'MediNest' },
    tagline: { type: String, default: 'Trusted care, close to home' },
    doctorName: { type: String, default: 'Dr. Meera Kulkarni' },
    doctorCredentials: { type: String, default: 'MBBS, MD (Internal Medicine)' },
    phone: { type: String, default: '+91 20 4812 9400' },
    email: { type: String, default: 'care@medinestclinic.in' },
    address: { type: String, default: '18, Baner Road, Near Orchid Square, Pune 411045' },
    newConsultationFee: { type: Number, default: 600 },
    followUpFee: { type: Number, default: 350 },
    priorityFee: { type: Number, default: 800 },
    pharmacyTaxRate: { type: Number, default: 0.05 },
    avgMinutesPerPatient: { type: Number, default: 12 },
    lowStockThreshold: { type: Number, default: 25 },
    expiryUrgentDays: { type: Number, default: 30 },
    expiryWarningDays: { type: Number, default: 90 },
    doctorStatus: {
      type: String,
      enum: ['on_time', 'delayed_15', 'delayed_30', 'paused'],
      default: 'on_time',
    },
  },
  { timestamps: true }
);
export const ClinicConfigModel = mongoose.model('ClinicConfig', clinicConfigSchema);

/* ---------------- Idempotency Keys (24h TTL) ---------------- */
const idempotencySchema = new Schema({
  key: { type: String, required: true, unique: true },
  method: { type: String, required: true },
  path: { type: String, required: true },
  statusCode: { type: Number, required: true },
  responseBody: { type: Schema.Types.Mixed },
  createdAt: { type: Date, default: Date.now, expires: 86400 },
});
export const IdempotencyModel = mongoose.model('IdempotencyKey', idempotencySchema);

/* ---------------- Audit Helper ---------------- */
export async function recordAudit(
  actor: { id: string; name: string; role: 'patient' | 'doctor' | 'pharmacy' | 'admin' },
  action: string,
  entityType: 'encounter' | 'prescription' | 'batch' | 'bill' | 'doctor',
  entityId: string,
  summary: string,
  meta?: Record<string, unknown>,
  session?: ClientSession
) {
  await AuditLogModel.create(
    [
      {
        action,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        entityType,
        entityId,
        summary,
        meta,
      },
    ],
    session ? { session } : undefined
  );
}
