import type { PaymentMethod } from '@/config/clinic';
import type { UserRole } from '@/config/permissions';
import type { ApiListResponse, ApiSingleResponse, ListQueryParams } from '@/types/api';
import type {
  AuditLogEntry,
  AuthSession,
  Bill,
  ClinicalNotes,
  ClinicRuntimeSettings,
  DispenseLinePayload,
  DoctorLiveStatus,
  Encounter,
  EncounterStatus,
  Medicine,
  MedicineBatch,
  Patient,
  Prescription,
  PrescriptionItem,
  UserAccount,
  VisitType,
  Vitals,
} from '@/types/models';

export interface ServiceActor {
  id: string;
  name: string;
  role: UserRole;
}

export interface BookAppointmentInput {
  patientMode: 'existing' | 'new';
  patientId?: string;
  patientName?: string;
  phone?: string;
  gender?: 'female' | 'male' | 'other';
  dob?: string;
  visitType: 'new' | 'follow_up' | 'priority';
  scheduledDate: string;
  slotTime: string;
  reason: string;
}

export interface CreateWalkInInput {
  patientId?: string;
  patientName?: string;
  phone?: string;
  gender?: 'female' | 'male' | 'other';
  reason: string;
  priority: boolean;
}

export interface SignPrescriptionInput {
  encounterId: string;
  diagnosis: string;
  items: Omit<PrescriptionItem, 'id' | 'dispensedQty'>[];
  generalAdvice?: string;
  followUpDate?: string;
  notes?: ClinicalNotes;
  vitals?: Vitals;
}

export interface RecordPaymentInput {
  billId: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  discountAmount?: number;
  discountReason?: string;
}

export interface PublicQueueEntry {
  id: string;
  tokenNo: number;
  displayName: string;
  status: EncounterStatus;
  priority: boolean;
  slotTime: string;
  estWaitMinutes: number;
}

export interface PublicQueueSnapshot {
  doctorStatus: DoctorLiveStatus;
  doctorName: string;
  doctorCredentials: string;
  avgMinutesPerPatient: number;
  current: PublicQueueEntry | null;
  nextThree: PublicQueueEntry[];
  waitingCount: number;
  totalActive: number;
}

export interface RegisterPatientInput {
  name: string;
  email: string;
  phone: string;
  password: string;
  gender: 'female' | 'male' | 'other';
  dob: string;
}

export interface CreateStaffInput {
  name: string;
  email: string;
  phone: string;
  role: 'doctor' | 'pharmacy' | 'admin';
  password: string;
  credentials?: string;
  specialization?: string;
}

export interface MediNestServices {
  auth: {
    login(email: string, password: string): Promise<ApiSingleResponse<AuthSession>>;
    register(input: RegisterPatientInput): Promise<ApiSingleResponse<AuthSession>>;
    me(): Promise<ApiSingleResponse<UserAccount>>;
    changePassword(currentPassword: string, newPassword: string): Promise<ApiSingleResponse<{ changed: boolean }>>;
    switchDemoRole(role: UserRole): Promise<ApiSingleResponse<AuthSession>>;
    logout(): Promise<void>;
    listStaff(): Promise<ApiListResponse<UserAccount>>;
    createStaff(input: CreateStaffInput): Promise<ApiSingleResponse<UserAccount>>;
    toggleStaffActive(userId: string): Promise<ApiSingleResponse<UserAccount>>;
  };
  clinic: {
    getSettings(): Promise<ApiSingleResponse<ClinicRuntimeSettings>>;
    updateSettings(patch: Partial<ClinicRuntimeSettings>): Promise<ApiSingleResponse<ClinicRuntimeSettings>>;
    getDoctorStatus(): Promise<ApiSingleResponse<DoctorLiveStatus>>;
    setDoctorStatus(status: DoctorLiveStatus, actor: ServiceActor): Promise<ApiSingleResponse<DoctorLiveStatus>>;
    getPublicQueue(): Promise<ApiSingleResponse<PublicQueueSnapshot>>;
    resetDemoData(): Promise<void>;
  };
  patients: {
    list(params?: ListQueryParams): Promise<ApiListResponse<Patient>>;
    getById(id: string): Promise<ApiSingleResponse<Patient>>;
    update(id: string, patch: Partial<Patient>): Promise<ApiSingleResponse<Patient>>;
  };
  encounters: {
    list(params?: ListQueryParams & { date?: string; patientId?: string }): Promise<ApiListResponse<Encounter>>;
    getById(id: string): Promise<ApiSingleResponse<Encounter>>;
    getBookedSlots(date: string): Promise<string[]>;
    book(input: BookAppointmentInput, actor?: ServiceActor): Promise<ApiSingleResponse<Encounter>>;
    createWalkIn(input: CreateWalkInInput, actor: ServiceActor): Promise<ApiSingleResponse<Encounter>>;
    transition(id: string, to: EncounterStatus, actor: ServiceActor, note?: string): Promise<ApiSingleResponse<Encounter>>;
    saveDraft(id: string, notes?: ClinicalNotes, vitals?: Vitals): Promise<{ savedAt: string }>;
    getDraft(id: string): Promise<{ notes?: ClinicalNotes; vitals?: Vitals; savedAt: string } | null>;
  };
  prescriptions: {
    list(params?: ListQueryParams & { patientId?: string; status?: string }): Promise<ApiListResponse<Prescription>>;
    getById(id: string): Promise<ApiSingleResponse<Prescription>>;
    getLastForPatient(patientId: string): Promise<ApiSingleResponse<Prescription | null>>;
    signAndSend(input: SignPrescriptionInput, actor: ServiceActor): Promise<ApiSingleResponse<Prescription>>;
  };
  inventory: {
    listMedicines(params?: ListQueryParams): Promise<ApiListResponse<Medicine>>;
    addMedicine(input: Omit<Medicine, 'id' | 'active'>): Promise<ApiSingleResponse<Medicine>>;
    listBatches(medicineId?: string): Promise<ApiListResponse<MedicineBatch>>;
    addBatch(input: Omit<MedicineBatch, 'id' | 'version' | 'createdAt' | 'updatedAt'>, actor: ServiceActor): Promise<ApiSingleResponse<MedicineBatch>>;
    adjustBatchQty(batchId: string, delta: number, reason: string, actor: ServiceActor): Promise<ApiSingleResponse<MedicineBatch>>;
  };
  dispense: {
    dispensePrescription(prescriptionId: string, lines: DispenseLinePayload[], actor: ServiceActor): Promise<ApiSingleResponse<{ prescription: Prescription; bill: Bill }>>;
  };
  billing: {
    list(params?: ListQueryParams & { patientId?: string }): Promise<ApiListResponse<Bill>>;
    getById(id: string): Promise<ApiSingleResponse<Bill>>;
    recordPayment(input: RecordPaymentInput, actor: ServiceActor): Promise<ApiSingleResponse<Bill>>;
    voidBill(billId: string, reason: string, actor: ServiceActor): Promise<ApiSingleResponse<Bill>>;
  };
  audit: {
    list(params?: ListQueryParams): Promise<ApiListResponse<AuditLogEntry>>;
  };
}

export type { VisitType };
