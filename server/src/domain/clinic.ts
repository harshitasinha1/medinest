import { differenceInCalendarDays, parseISO, startOfDay } from 'date-fns';
import { round2 } from '../utils/http.js';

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

export const ALLOWED_TRANSITIONS: Record<EncounterStatus, EncounterStatus[]> = {
  booked: ['checked_in', 'waiting', 'cancelled', 'no_show'],
  checked_in: ['waiting', 'in_consultation', 'cancelled', 'no_show'],
  waiting: ['in_consultation', 'no_show', 'cancelled'],
  in_consultation: ['sent_to_pharmacy', 'ready_to_bill', 'completed'],
  sent_to_pharmacy: ['ready_to_bill', 'completed'],
  ready_to_bill: ['completed'],
  completed: [],
  no_show: ['checked_in', 'waiting'],
  cancelled: [],
};

export function canTransitionEncounter(from: EncounterStatus, to: EncounterStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function daysUntilExpiry(expiryDate: string, today = new Date()): number {
  return differenceInCalendarDays(startOfDay(parseISO(expiryDate)), startOfDay(today));
}

export function findAllergyConflicts(
  medicine: { name: string; genericName: string; allergyTags: string[] },
  patientAllergies: string[]
): string[] {
  if (!patientAllergies.length) return [];
  const haystack = [medicine.name, medicine.genericName, ...medicine.allergyTags]
    .join(' ')
    .toLowerCase();
  return patientAllergies.filter((a) => {
    const token = a.trim().toLowerCase();
    return token.length > 2 && haystack.includes(token);
  });
}

export interface CalcBillLine {
  quantity: number;
  unitPrice: number;
  taxRate: number;
  lineSubtotal: number;
  lineTax: number;
  lineTotal: number;
}

export function computeLineAmounts(quantity: number, unitPrice: number, taxRate: number): CalcBillLine {
  const lineSubtotal = round2(quantity * unitPrice);
  const lineTax = round2(lineSubtotal * taxRate);
  return { quantity, unitPrice, taxRate, lineSubtotal, lineTax, lineTotal: round2(lineSubtotal + lineTax) };
}

export function computeBillTotals(
  items: { lineSubtotal: number; lineTax: number }[],
  payments: { amount: number }[],
  discountAmount = 0,
  isVoided = false
) {
  const subtotal = round2(items.reduce((s, i) => s + i.lineSubtotal, 0));
  const taxTotal = round2(items.reduce((s, i) => s + i.lineTax, 0));
  const safeDiscount = Math.max(0, Math.min(discountAmount, subtotal + taxTotal));
  const grandTotal = round2(subtotal + taxTotal - safeDiscount);
  const amountPaid = round2(payments.reduce((s, p) => s + p.amount, 0));
  const balanceDue = round2(Math.max(0, grandTotal - amountPaid));

  let status: 'unpaid' | 'partial' | 'paid' | 'voided' = 'unpaid';
  if (isVoided) status = 'voided';
  else if (grandTotal > 0 && balanceDue <= 0.01) status = 'paid';
  else if (amountPaid > 0 && balanceDue > 0.01) status = 'partial';

  return { subtotal, taxTotal, discountAmount: safeDiscount, grandTotal, amountPaid, balanceDue, status };
}
