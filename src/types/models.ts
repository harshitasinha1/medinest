import type { PaymentMethod } from '@/config/clinic';
import type { UserRole } from '@/config/permissions';

export type EncounterStatus =
  | 'booked'
  | 'checked_in'
  | 'waiting'
  | 'in_consultation'
  | 'sent_to_pharmacy'
  | 'ready_to_bill'
  | 'completed'
  | 'no_show'
  | 'cancelled';

export type DoctorLiveStatus = 'on_time' | 'delayed_15' | 'delayed_30' | 'paused';

export type VisitType = 'new' | 'follow_up' | 'walk_in' | 'priority';

export type PrescriptionStatus = 'draft' | 'signed' | 'partially_dispensed' | 'dispensed';

export type BillStatus = 'unpaid' | 'partial' | 'paid' | 'voided';

export type AuditAction =
  | 'encounter.created'
  | 'encounter.transition'
  | 'prescription.signed'
  | 'batch.dispensed'
  | 'bill.created'
  | 'bill.paid'
  | 'bill.voided'
  | 'stock.adjusted'
  | 'doctor.status_changed';

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  phone: string;
  active: boolean;
  linkedPatientId?: string;
  specialization?: string;
  credentials?: string;
  createdAt: string;
}

export interface AuthSession {
  accessToken: string;
  user: UserAccount;
  expiresAt: string;
}

export interface Patient {
  id: string;
  uhid: string;
  name: string;
  phone: string;
  email?: string;
  gender: 'female' | 'male' | 'other';
  dob: string; // ISO date YYYY-MM-DD
  bloodGroup?: string;
  allergies: string[];
  chronicConditions: string[];
  emergencyContact?: string;
  address?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Vitals {
  bpSystolic?: number;
  bpDiastolic?: number;
  pulseBpm?: number;
  tempF?: number;
  spo2?: number;
  weightKg?: number;
  heightCm?: number;
}

export interface ClinicalNotes {
  chiefComplaint: string;
  history: string;
  examination: string;
  diagnosis: string;
  advice: string;
  followUpDate?: string;
}

export interface Encounter {
  id: string;
  tokenNo: number;
  patientId: string;
  doctorId: string;
  visitType: VisitType;
  status: EncounterStatus;
  scheduledDate: string; // YYYY-MM-DD
  slotTime: string; // HH:mm
  reason: string;
  priority: boolean;
  vitals?: Vitals;
  notes?: ClinicalNotes;
  prescriptionId?: string;
  billId?: string;
  version: number;
  checkedInAt?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Medicine {
  id: string;
  name: string;
  genericName: string;
  category: string;
  form: 'tablet' | 'capsule' | 'syrup' | 'drops' | 'injection' | 'ointment';
  strength: string;
  unit: string;
  lowStockThreshold: number;
  allergyTags: string[];
  active: boolean;
}

export interface MedicineBatch {
  id: string;
  medicineId: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  unitPrice: number; // MRP / selling price per unit
  costPrice: number;
  quantityOnHand: number;
  supplier: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PrescriptionItem {
  id: string;
  medicineId: string;
  medicineName: string;
  morning: number;
  afternoon: number;
  night: number;
  timing: 'before_food' | 'after_food' | 'with_food' | 'sos';
  durationDays: number;
  prescribedQty: number;
  dispensedQty: number;
  instructions?: string;
  allergyOverrideNote?: string;
}

export interface Prescription {
  id: string;
  encounterId: string;
  patientId: string;
  doctorId: string;
  status: PrescriptionStatus;
  diagnosis: string;
  items: PrescriptionItem[];
  generalAdvice?: string;
  followUpDate?: string;
  signedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DispenseAllocation {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitPrice: number;
}

export interface DispenseLinePayload {
  prescriptionItemId: string;
  medicineId: string;
  allocations: { batchId: string; quantity: number }[];
}

export interface BillLineItem {
  id: string;
  kind: 'consultation' | 'pharmacy';
  description: string;
  medicineId?: string;
  batchNumber?: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  lineSubtotal: number;
  lineTax: number;
  lineTotal: number;
}

export interface BillPayment {
  id: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  paidAt: string;
  recordedBy: string;
}

export interface Bill {
  id: string;
  invoiceNo: string;
  encounterId: string;
  patientId: string;
  status: BillStatus;
  items: BillLineItem[];
  subtotal: number;
  taxTotal: number;
  discountAmount: number;
  discountReason?: string;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  payments: BillPayment[];
  voidReason?: string;
  voidedAt?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  entityType: 'encounter' | 'prescription' | 'batch' | 'bill' | 'doctor';
  entityId: string;
  summary: string;
  meta?: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface ClinicRuntimeSettings {
  clinicName: string;
  tagline: string;
  doctorName: string;
  doctorCredentials: string;
  phone: string;
  email: string;
  address: string;
  newConsultationFee: number;
  followUpFee: number;
  priorityFee: number;
  pharmacyTaxRate: number;
  avgMinutesPerPatient: number;
  lowStockThreshold: number;
  expiryUrgentDays: number;
  expiryWarningDays: number;
}
