import type { ApiListResponse, ApiSingleResponse } from '@/types/api';
import type {
  AuditLogEntry,
  AuthSession,
  Bill,
  ClinicRuntimeSettings,
  DoctorLiveStatus,
  Encounter,
  Medicine,
  MedicineBatch,
  Patient,
  Prescription,
  UserAccount,
} from '@/types/models';
import type { MediNestServices, PublicQueueSnapshot } from '@/services/contracts';
import { createIdempotencyKey, httpRequest, setStoredToken } from '@/services/httpClient';

/**
 * HTTP API adapter for the future Node.js + Express + MongoDB backend.
 * Flip VITE_USE_MOCKS=false in .env to switch from mockServices to apiServices.
 */
export const apiServices: MediNestServices = {
  auth: {
    async login(email, password) {
      const res = await httpRequest<ApiSingleResponse<AuthSession>>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setStoredToken(res.data.accessToken);
      return res;
    },
    async register(input) {
      const res = await httpRequest<ApiSingleResponse<AuthSession>>('/auth/register', {
        method: 'POST',
        body: input,
      });
      setStoredToken(res.data.accessToken);
      return res;
    },
    me: () => httpRequest<ApiSingleResponse<UserAccount>>('/auth/me'),
    changePassword: (currentPassword, newPassword) =>
      httpRequest<ApiSingleResponse<{ changed: boolean }>>('/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      }),
    async switchDemoRole(role) {
      const res = await httpRequest<ApiSingleResponse<AuthSession>>('/auth/demo-switch', {
        method: 'POST',
        body: { role },
      });
      setStoredToken(res.data.accessToken);
      return res;
    },
    async logout() {
      await httpRequest<void>('/auth/logout', { method: 'POST' });
      setStoredToken(null);
    },
    listStaff: () => httpRequest<ApiListResponse<UserAccount>>('/staff'),
    createStaff: (input) =>
      httpRequest<ApiSingleResponse<UserAccount>>('/staff', { method: 'POST', body: input }),
    toggleStaffActive: (userId) =>
      httpRequest<ApiSingleResponse<UserAccount>>(`/staff/${userId}/toggle-active`, { method: 'PATCH' }),
  },
  clinic: {
    getSettings: () => httpRequest<ApiSingleResponse<ClinicRuntimeSettings>>('/clinic/settings'),
    updateSettings: (patch) =>
      httpRequest<ApiSingleResponse<ClinicRuntimeSettings>>('/clinic/settings', { method: 'PATCH', body: patch }),
    getDoctorStatus: () => httpRequest<ApiSingleResponse<DoctorLiveStatus>>('/clinic/doctor-status'),
    setDoctorStatus: (status) =>
      httpRequest<ApiSingleResponse<DoctorLiveStatus>>('/clinic/doctor-status', { method: 'PATCH', body: { status } }),
    getPublicQueue: () =>
      httpRequest<ApiSingleResponse<PublicQueueSnapshot>>('/clinic/public-queue'),
    async resetDemoData() {
      await httpRequest<void>('/admin/reset-demo', { method: 'POST' });
    },
  },
  patients: {
    list: (params) => httpRequest<ApiListResponse<Patient>>('/patients', { query: { ...params } }),
    getById: (id) => httpRequest<ApiSingleResponse<Patient>>(`/patients/${id}`),
    update: (id, patch) => httpRequest<ApiSingleResponse<Patient>>(`/patients/${id}`, { method: 'PATCH', body: patch }),
  },
  encounters: {
    list: (params) => httpRequest<ApiListResponse<Encounter>>('/encounters', { query: { ...params } }),
    getById: (id) => httpRequest<ApiSingleResponse<Encounter>>(`/encounters/${id}`),
    getBookedSlots: async (date) => {
      const res = await httpRequest<ApiSingleResponse<string[]>>('/appointments/booked-slots', { query: { date } });
      return res.data;
    },
    book: (input) =>
      httpRequest<ApiSingleResponse<Encounter>>('/appointments', {
        method: 'POST',
        body: input,
        idempotencyKey: createIdempotencyKey('book'),
      }),
    createWalkIn: (input) =>
      httpRequest<ApiSingleResponse<Encounter>>('/encounters/walk-in', {
        method: 'POST',
        body: input,
        idempotencyKey: createIdempotencyKey('walkin'),
      }),
    transition: (id, to, _actor, note) =>
      httpRequest<ApiSingleResponse<Encounter>>(`/encounters/${id}/transition`, {
        method: 'POST',
        body: { to, note },
      }),
    saveDraft: (id, notes, vitals) =>
      httpRequest<{ savedAt: string }>(`/encounters/${id}/draft`, { method: 'PUT', body: { notes, vitals } }),
    getDraft: (id) => httpRequest<{ notes?: Encounter['notes']; vitals?: Encounter['vitals']; savedAt: string } | null>(`/encounters/${id}/draft`),
  },
  prescriptions: {
    list: (params) => httpRequest<ApiListResponse<Prescription>>('/prescriptions', { query: { ...params } }),
    getById: (id) => httpRequest<ApiSingleResponse<Prescription>>(`/prescriptions/${id}`),
    getLastForPatient: (patientId) =>
      httpRequest<ApiSingleResponse<Prescription | null>>(`/patients/${patientId}/last-prescription`),
    signAndSend: (input) =>
      httpRequest<ApiSingleResponse<Prescription>>('/prescriptions/sign', {
        method: 'POST',
        body: input,
        idempotencyKey: createIdempotencyKey('rx'),
      }),
  },
  inventory: {
    listMedicines: (params) => httpRequest<ApiListResponse<Medicine>>('/inventory/medicines', { query: { ...params } }),
    addMedicine: (input) => httpRequest<ApiSingleResponse<Medicine>>('/inventory/medicines', { method: 'POST', body: input }),
    listBatches: (medicineId) => httpRequest<ApiListResponse<MedicineBatch>>('/inventory/batches', { query: { medicineId } }),
    addBatch: (input) => httpRequest<ApiSingleResponse<MedicineBatch>>('/inventory/batches', { method: 'POST', body: input }),
    adjustBatchQty: (batchId, delta, reason) =>
      httpRequest<ApiSingleResponse<MedicineBatch>>(`/inventory/batches/${batchId}/adjust`, {
        method: 'PATCH',
        body: { delta, reason },
      }),
  },
  dispense: {
    dispensePrescription: (prescriptionId, lines) =>
      httpRequest<ApiSingleResponse<{ prescription: Prescription; bill: Bill }>>(`/pharmacy/dispense/${prescriptionId}`, {
        method: 'POST',
        body: { lines },
        idempotencyKey: createIdempotencyKey('dispense'),
      }),
  },
  billing: {
    list: (params) => httpRequest<ApiListResponse<Bill>>('/bills', { query: { ...params } }),
    getById: (id) => httpRequest<ApiSingleResponse<Bill>>(`/bills/${id}`),
    recordPayment: (input) =>
      httpRequest<ApiSingleResponse<Bill>>(`/bills/${input.billId}/payments`, {
        method: 'POST',
        body: input,
        idempotencyKey: createIdempotencyKey('pay'),
      }),
    voidBill: (billId, reason) =>
      httpRequest<ApiSingleResponse<Bill>>(`/bills/${billId}/void`, { method: 'POST', body: { reason } }),
  },
  audit: {
    list: (params) => httpRequest<ApiListResponse<AuditLogEntry>>('/audit-logs', { query: { ...params } }),
  },
};
