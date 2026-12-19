import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const bookingSchema = z.object({
  patientMode: z.enum(['existing', 'new']),
  patientId: z.string().optional(),
  patientName: z.string().min(2, 'Patient name is required').optional().or(z.literal('')),
  phone: z.string().min(8, 'Valid phone number required').optional().or(z.literal('')),
  gender: z.enum(['female', 'male', 'other']).optional(),
  dob: z.string().optional(),
  visitType: z.enum(['new', 'follow_up', 'priority']),
  scheduledDate: z.string().min(10, 'Choose an appointment date'),
  slotTime: z.string().min(4, 'Select a time slot'),
  reason: z.string().min(3, 'Please briefly describe your concern'),
});

export type BookingFormValues = z.infer<typeof bookingSchema>;

export const walkInSchema = z.object({
  patientId: z.string().optional(),
  patientName: z.string().optional(),
  phone: z.string().optional(),
  gender: z.enum(['female', 'male', 'other']).default('female'),
  reason: z.string().min(2, 'Visit reason is required'),
  priority: z.boolean().default(false),
});

export type WalkInFormValues = z.infer<typeof walkInSchema>;

export const vitalsSchema = z.object({
  bpSystolic: z.coerce.number().min(50).max(260).optional().or(z.literal('')),
  bpDiastolic: z.coerce.number().min(30).max(160).optional().or(z.literal('')),
  pulseBpm: z.coerce.number().min(30).max(220).optional().or(z.literal('')),
  tempF: z.coerce.number().min(94).max(108).optional().or(z.literal('')),
  spo2: z.coerce.number().min(50).max(100).optional().or(z.literal('')),
  weightKg: z.coerce.number().min(1).max(300).optional().or(z.literal('')),
  heightCm: z.coerce.number().min(30).max(250).optional().or(z.literal('')),
});

export const patientProfileSchema = z.object({
  name: z.string().min(2, 'Full name is required'),
  phone: z.string().min(8, 'Phone number is required'),
  email: z.string().email('Valid email required').optional().or(z.literal('')),
  bloodGroup: z.string().optional(),
  allergiesText: z.string().optional(),
  chronicText: z.string().optional(),
  emergencyContact: z.string().optional(),
  address: z.string().optional(),
});

export type PatientProfileFormValues = z.infer<typeof patientProfileSchema>;

export const addBatchSchema = z.object({
  medicineId: z.string().min(1, 'Select a medicine'),
  batchNumber: z.string().min(2, 'Batch number required'),
  expiryDate: z.string().min(10, 'Expiry date required'),
  quantityOnHand: z.coerce.number().int().min(1, 'Quantity must be at least 1'),
  unitPrice: z.coerce.number().min(0.5, 'Unit price required'),
  costPrice: z.coerce.number().min(0, 'Cost price required'),
  supplier: z.string().min(2, 'Supplier name required'),
});

export type AddBatchFormValues = z.infer<typeof addBatchSchema>;

export const contactSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  phone: z.string().min(8, 'Phone number is required'),
  email: z.string().email('Valid email required').optional().or(z.literal('')),
  message: z.string().min(10, 'Please enter at least 10 characters'),
});

export type ContactFormValues = z.infer<typeof contactSchema>;
