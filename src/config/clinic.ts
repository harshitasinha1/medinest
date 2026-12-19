export type PaymentMethod = 'cash' | 'upi' | 'card' | 'other';

export const CLINIC_CONFIG = {
  brand: {
    name: 'MediNest',
    tagline: 'Trusted care, close to home',
    wordmarkSubtitle: 'Neighborhood Family Clinic & Pharmacy',
    shortCode: 'MN',
  },
  doctor: {
    name: 'Dr. Meera Kulkarni',
    credentials: 'MBBS, MD (Internal Medicine)',
    registrationNo: 'MMC-2014-48291',
    experienceYears: 12,
    languages: ['English', 'Hindi', 'Marathi'],
    bio: 'Dr. Meera Kulkarni specializes in preventive family care, chronic lifestyle management, and acute outpatient medicine. She founded MediNest to bring calm, evidence-based consultations close to the neighborhood.',
  },
  contact: {
    phone: '+91 20 4812 9400',
    emergencyPhone: '+91 98220 44108',
    email: 'care@medinestclinic.in',
    addressLine1: '18, Baner Road, Near Orchid Square',
    addressLine2: 'Pune, Maharashtra 411045',
    mapNote: 'Ground floor wheelchair-accessible entrance with patient parking.',
  },
  locale: {
    code: 'en-IN',
    currency: 'INR',
    currencySymbol: '₹',
    timezone: 'Asia/Kolkata',
    taxLabel: 'GST',
    pharmacyTaxRate: 0.05, // 5% GST on pharmacy medicines
    consultationTaxRate: 0, // healthcare consultation exempt
  },
  fees: {
    newConsultation: 600,
    followUp: 350,
    followUpWindowDays: 7,
    priorityConsultation: 800,
  },
  paymentMethods: [
    { value: 'upi', label: 'UPI' },
    { value: 'cash', label: 'Cash' },
    { value: 'card', label: 'Card' },
    { value: 'other', label: 'Other' },
  ] as const,
  timings: {
    avgMinutesPerPatient: 12,
    slotDurationMinutes: 15,
    schedule: [
      { day: 'Monday – Friday', morning: '09:30 AM – 01:00 PM', evening: '05:00 PM – 08:30 PM', open: true },
      { day: 'Saturday', morning: '09:30 AM – 02:00 PM', evening: 'Closed', open: true },
      { day: 'Sunday', morning: 'Closed (Emergency on call)', evening: 'Closed', open: false },
    ],
  },
  alerts: {
    defaultLowStockThreshold: 25,
    expiryUrgentDays: 30,
    expiryWarningDays: 90,
  },
  images: {
    heroClinic: '/images/clinic-hero.jpg',
    doctorPortrait: '/images/doctor-portrait.jpg',
    pharmacyInterior: '/images/pharmacy-counter.jpg',
  },
  services: [
    {
      id: 'svc-general',
      title: 'General & Acute Care',
      description: 'Fevers, respiratory infections, stomach ailments, migraines, and same-day sick visits with clear treatment plans.',
      fee: 600,
      duration: '15 min',
    },
    {
      id: 'svc-chronic',
      title: 'Diabetes & Hypertension',
      description: 'Structured HbA1c tracking, BP titration, medication review, and realistic nutrition coaching every quarter.',
      fee: 600,
      duration: '20 min',
    },
    {
      id: 'svc-preventive',
      title: 'Preventive Health Checks',
      description: 'Annual physicals, thyroid & lipid reviews, anemia screening, and personalized wellness roadmaps.',
      fee: 900,
      duration: '25 min',
    },
    {
      id: 'svc-pediatric',
      title: 'Family & Senior Care',
      description: 'Continuity of care across generations—from adolescent checkups to polypharmacy reviews for older adults.',
      fee: 600,
      duration: '20 min',
    },
    {
      id: 'svc-followup',
      title: 'Follow-up & Report Review',
      description: 'Quick lab interpretation and prescription adjustments within 7 days of your primary consultation.',
      fee: 350,
      duration: '10 min',
    },
    {
      id: 'svc-pharmacy',
      title: 'In-House FEFO Pharmacy',
      description: 'Batch-verified medicines dispensed directly after consultation with transparent expiry tracking and printed receipts.',
      fee: 0,
      duration: '5 min',
    },
  ],
} as const;

export function formatMoney(amount: number): string {
  return new Intl.NumberFormat(CLINIC_CONFIG.locale.code, {
    style: 'currency',
    currency: CLINIC_CONFIG.locale.currency,
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}
