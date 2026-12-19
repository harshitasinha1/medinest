import type { Medicine, PrescriptionItem } from '@/types/models';

export const TIMING_LABEL: Record<PrescriptionItem['timing'], string> = {
  before_food: 'Before Food',
  after_food: 'After Food',
  with_food: 'With Food',
  sos: 'As Needed (SOS)',
};

export function formatDosagePattern(item: Pick<PrescriptionItem, 'morning' | 'afternoon' | 'night'>): string {
  return `${item.morning}-${item.afternoon}-${item.night}`;
}

export function calculatePrescribedQty(
  morning: number,
  afternoon: number,
  night: number,
  durationDays: number
): number {
  const daily = Math.max(0, morning) + Math.max(0, afternoon) + Math.max(0, night);
  const total = Math.ceil(daily * Math.max(1, durationDays));
  return total > 0 ? total : 1;
}

/**
 * Simulated drug-allergy conflict check.
 * Checks medicine allergy tags & name tokens against patient's recorded allergies.
 */
export function findAllergyConflicts(
  medicine: Pick<Medicine, 'name' | 'genericName' | 'allergyTags'>,
  patientAllergies: string[]
): string[] {
  if (!patientAllergies.length) return [];
  const normalizedHaystack = [
    medicine.name,
    medicine.genericName,
    ...medicine.allergyTags,
  ]
    .join(' ')
    .toLowerCase();

  return patientAllergies.filter((allergy) => {
    const token = allergy.trim().toLowerCase();
    return token.length > 2 && normalizedHaystack.includes(token);
  });
}
