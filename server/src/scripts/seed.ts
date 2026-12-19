import bcrypt from 'bcryptjs';
import { addDays, format } from 'date-fns';
import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../db/connection.js';
import {
  AuditLogModel,
  BillModel,
  ClinicConfigModel,
  CounterModel,
  EncounterModel,
  MedicineBatchModel,
  MedicineModel,
  PatientModel,
  PrescriptionModel,
  UserModel,
} from '../db/models.js';
import { computeBillTotals, computeLineAmounts } from '../domain/clinic.js';

const d = (offset: number) => format(addDays(new Date(), offset), 'yyyy-MM-dd');

async function seed() {
  await connectDatabase();
  const passwordHash = await bcrypt.hash(env.SEED_DEFAULT_PASSWORD, 10);

  // Idempotent reset for dev seeding
  const force = process.argv.includes('--reset');
  const existingUsers = await UserModel.countDocuments();
  if (existingUsers > 0 && !force) {
    console.log('[seed] Database already contains data. Pass --reset to wipe & re-seed.');
    await disconnectDatabase();
    return;
  }

  if (force) {
    await Promise.all([
      UserModel.deleteMany({}),
      PatientModel.deleteMany({}),
      EncounterModel.deleteMany({}),
      MedicineModel.deleteMany({}),
      MedicineBatchModel.deleteMany({}),
      PrescriptionModel.deleteMany({}),
      BillModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
      CounterModel.deleteMany({}),
      ClinicConfigModel.deleteMany({}),
    ]);
  }

  await ClinicConfigModel.create({ _id: 'singleton' });

  const patients = await PatientModel.insertMany([
    { uhid: 'MN-1001', name: 'Aarav Sharma', phone: '+91 98500 22001', email: 'patient@medinest.in', gender: 'male', dob: '1991-04-12', bloodGroup: 'B+', allergies: ['Penicillin'], chronicConditions: ['Mild Asthma'], address: 'Balewadi, Pune' },
    { uhid: 'MN-1002', name: 'Priya Nair', phone: '+91 98500 22002', gender: 'female', dob: '1986-09-23', bloodGroup: 'O+', allergies: ['Ibuprofen'], chronicConditions: ['Hypothyroidism'], address: 'Baner Road, Pune' },
    { uhid: 'MN-1003', name: 'Rajesh Verma', phone: '+91 98500 22003', gender: 'male', dob: '1965-02-08', bloodGroup: 'A+', allergies: ['Sulfa'], chronicConditions: ['Type 2 Diabetes', 'Hypertension'], address: 'Aundh, Pune' },
    { uhid: 'MN-1004', name: 'Kavita Deshpande', phone: '+91 98500 22004', gender: 'female', dob: '1978-11-17', bloodGroup: 'AB+', allergies: [], chronicConditions: ['Hypertension'], address: 'Pashan, Pune' },
    { uhid: 'MN-1005', name: 'Meenakshi Iyer', phone: '+91 98500 22006', gender: 'female', dob: '1959-03-14', bloodGroup: 'B+', allergies: [], chronicConditions: ['Osteoarthritis', 'Type 2 Diabetes'], address: 'Sus Road, Pune' },
    { uhid: 'MN-1006', name: 'Riya Chatterjee', phone: '+91 98500 22014', gender: 'female', dob: '1990-03-22', bloodGroup: 'A+', allergies: ['Cephalosporin'], chronicConditions: [], address: 'Baner, Pune' },
  ]);

  const [doctor, pharmacy] = await UserModel.insertMany([
    { email: 'doctor@medinest.in', passwordHash, name: 'Dr. Meera Kulkarni', role: 'doctor', phone: '+91 98220 11001', credentials: 'MBBS, MD (Internal Medicine)', specialization: 'Internal Medicine' },
    { email: 'pharmacy@medinest.in', passwordHash, name: 'Rohan Deshmukh', role: 'pharmacy', phone: '+91 98220 11002', credentials: 'B.Pharm' },
    { email: 'admin@medinest.in', passwordHash, name: 'Sneha Patil', role: 'admin', phone: '+91 98220 11003', credentials: 'Clinic Operations' },
    { email: 'patient@medinest.in', passwordHash, name: 'Aarav Sharma', role: 'patient', phone: '+91 98500 22001', linkedPatientId: String(patients[0]._id) },
  ]);

  const meds = await MedicineModel.insertMany([
    { name: 'Paracetamol 650mg', genericName: 'Acetaminophen', category: 'Analgesic', form: 'tablet', strength: '650mg', unit: 'tab', lowStockThreshold: 40, allergyTags: [] },
    { name: 'Amoxicillin + Clavulanate 625', genericName: 'Amoxicillin/Clavulanic Acid', category: 'Antibiotic', form: 'tablet', strength: '625mg', unit: 'tab', lowStockThreshold: 25, allergyTags: ['penicillin', 'amoxicillin'] },
    { name: 'Azithromycin 500mg', genericName: 'Azithromycin', category: 'Antibiotic', form: 'tablet', strength: '500mg', unit: 'tab', lowStockThreshold: 20, allergyTags: ['macrolide'] },
    { name: 'Pantoprazole 40mg', genericName: 'Pantoprazole', category: 'PPI', form: 'tablet', strength: '40mg', unit: 'tab', lowStockThreshold: 30, allergyTags: [] },
    { name: 'Cetirizine 10mg', genericName: 'Cetirizine HCl', category: 'Antihistamine', form: 'tablet', strength: '10mg', unit: 'tab', lowStockThreshold: 30, allergyTags: [] },
    { name: 'Metformin 500mg SR', genericName: 'Metformin', category: 'Antidiabetic', form: 'tablet', strength: '500mg', unit: 'tab', lowStockThreshold: 50, allergyTags: [] },
    { name: 'Telmisartan 40mg', genericName: 'Telmisartan', category: 'Antihypertensive', form: 'tablet', strength: '40mg', unit: 'tab', lowStockThreshold: 30, allergyTags: [] },
    { name: 'Ibuprofen 400mg', genericName: 'Ibuprofen', category: 'NSAID', form: 'tablet', strength: '400mg', unit: 'tab', lowStockThreshold: 25, allergyTags: ['ibuprofen', 'nsaid', 'aspirin'] },
  ]);

  await MedicineBatchModel.insertMany([
    { medicineId: String(meds[0]._id), batchNumber: 'PCM-2409A', expiryDate: d(22), unitPrice: 2.5, costPrice: 1.3, quantityOnHand: 8, supplier: 'Sahyadri Pharma' },
    { medicineId: String(meds[0]._id), batchNumber: 'PCM-2501B', expiryDate: d(240), unitPrice: 2.8, costPrice: 1.5, quantityOnHand: 180, supplier: 'Sahyadri Pharma' },
    { medicineId: String(meds[1]._id), batchNumber: 'AMX-2411A', expiryDate: d(68), unitPrice: 18, costPrice: 11, quantityOnHand: 18, supplier: 'MedLine Distributors' },
    { medicineId: String(meds[2]._id), batchNumber: 'AZT-2408X', expiryDate: d(-14), unitPrice: 24, costPrice: 14, quantityOnHand: 12, supplier: 'Deccan Lifecare' }, // EXPIRED
    { medicineId: String(meds[2]._id), batchNumber: 'AZT-2501A', expiryDate: d(195), unitPrice: 26, costPrice: 15, quantityOnHand: 42, supplier: 'Deccan Lifecare' },
    { medicineId: String(meds[3]._id), batchNumber: 'PNT-2410A', expiryDate: d(18), unitPrice: 9.5, costPrice: 5.2, quantityOnHand: 22, supplier: 'Sahyadri Pharma' },
    { medicineId: String(meds[4]._id), batchNumber: 'CTZ-2412A', expiryDate: d(150), unitPrice: 4, costPrice: 1.8, quantityOnHand: 85, supplier: 'Apex Pharma' },
    { medicineId: String(meds[5]._id), batchNumber: 'MTF-2411A', expiryDate: d(74), unitPrice: 5.5, costPrice: 3.1, quantityOnHand: 36, supplier: 'MedLine Distributors' },
    { medicineId: String(meds[6]._id), batchNumber: 'TLM-2501A', expiryDate: d(210), unitPrice: 12, costPrice: 6.8, quantityOnHand: 70, supplier: 'Sahyadri Pharma' },
    { medicineId: String(meds[7]._id), batchNumber: 'IBU-2412C', expiryDate: d(180), unitPrice: 4.5, costPrice: 2.1, quantityOnHand: 64, supplier: 'Deccan Lifecare' },
  ]);

  const today = d(0);
  const enc1 = await EncounterModel.create({
    tokenNo: 1, patientId: String(patients[0]._id), doctorId: String(doctor._id),
    visitType: 'new', status: 'in_consultation', scheduledDate: today, slotTime: '10:00',
    reason: 'Persistent dry cough & mild wheezing', priority: false,
    vitals: { bpSystolic: 122, bpDiastolic: 78, pulseBpm: 84, tempF: 98.8, spo2: 97 },
  });
  const enc2 = await EncounterModel.create({
    tokenNo: 2, patientId: String(patients[1]._id), doctorId: String(doctor._id),
    visitType: 'new', status: 'sent_to_pharmacy', scheduledDate: today, slotTime: '10:15',
    reason: 'Fever, body ache & sore throat', priority: false,
    vitals: { bpSystolic: 118, bpDiastolic: 76, pulseBpm: 92, tempF: 101.2, spo2: 98 },
  });
  await EncounterModel.create({
    tokenNo: 3, patientId: String(patients[4]._id), doctorId: String(doctor._id),
    visitType: 'priority', status: 'waiting', scheduledDate: today, slotTime: '10:30',
    reason: 'Dizziness & elevated home BP', priority: true,
  });

  const rx = await PrescriptionModel.create({
    encounterId: String(enc2._id),
    patientId: String(patients[1]._id),
    doctorId: String(doctor._id),
    status: 'signed',
    diagnosis: 'Acute viral pharyngitis',
    generalAdvice: 'Warm saline gargles & adequate hydration.',
    signedAt: new Date().toISOString(),
    items: [
      { id: 'rxi-1', medicineId: String(meds[0]._id), medicineName: meds[0].name, morning: 1, afternoon: 1, night: 1, timing: 'after_food', durationDays: 4, prescribedQty: 12, dispensedQty: 0 },
      { id: 'rxi-2', medicineId: String(meds[3]._id), medicineName: meds[3].name, morning: 1, afternoon: 0, night: 0, timing: 'before_food', durationDays: 5, prescribedQty: 5, dispensedQty: 0 },
    ],
  });
  enc2.prescriptionId = String(rx._id);
  await enc2.save();

  const consultLine = { id: 'bl-1', kind: 'consultation' as const, description: 'General Consultation', ...computeLineAmounts(1, 600, 0) };
  await BillModel.create({
    invoiceNo: `INV-${new Date().getFullYear()}-1001`,
    encounterId: String(enc2._id),
    patientId: String(patients[1]._id),
    items: [consultLine],
    payments: [],
    ...computeBillTotals([consultLine], [], 0, false),
  });

  await CounterModel.insertMany([
    { _id: 'uhid', seq: 1006 },
    { _id: `token:${today}`, seq: 3 },
    { _id: 'invoice', seq: 1001 },
  ]);

  await AuditLogModel.create([
    { action: 'encounter.transition', actorId: String(doctor._id), actorName: doctor.name, actorRole: 'doctor', entityType: 'encounter', entityId: String(enc1._id), summary: 'Token #1 moved waiting → in_consultation' },
    { action: 'prescription.signed', actorId: String(doctor._id), actorName: doctor.name, actorRole: 'doctor', entityType: 'prescription', entityId: String(rx._id), summary: 'Signed Rx (2 medicines) for Priya Nair' },
    { action: 'stock.adjusted', actorId: String(pharmacy._id), actorName: pharmacy.name, actorRole: 'pharmacy', entityType: 'batch', entityId: 'AZT-2408X', summary: 'Flagged Azithromycin batch AZT-2408X as expired' },
  ]);

  console.log('[seed] MediNest MongoDB database seeded successfully!');
  console.log(`[seed] Demo accounts password: ${env.SEED_DEFAULT_PASSWORD}`);
  await disconnectDatabase();
}

seed().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
