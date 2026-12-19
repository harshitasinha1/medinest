import type { BillLineItem, BillPayment, BillStatus } from '@/types/models';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function buildBillLineItem(params: {
  id: string;
  kind: 'consultation' | 'pharmacy';
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  medicineId?: string;
  batchNumber?: string;
}): BillLineItem {
  const lineSubtotal = round2(params.quantity * params.unitPrice);
  const lineTax = round2(lineSubtotal * params.taxRate);
  return {
    ...params,
    lineSubtotal,
    lineTax,
    lineTotal: round2(lineSubtotal + lineTax),
  };
}

/**
 * Pure billing totals calculator — reusable directly on the Node/Express backend.
 */
export function calculateBillTotals(
  items: BillLineItem[],
  payments: BillPayment[],
  discountAmount = 0,
  isVoided = false
): {
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  status: BillStatus;
} {
  const subtotal = round2(items.reduce((s, i) => s + i.lineSubtotal, 0));
  const taxTotal = round2(items.reduce((s, i) => s + i.lineTax, 0));
  const safeDiscount = Math.max(0, Math.min(discountAmount, subtotal + taxTotal));
  const grandTotal = round2(subtotal + taxTotal - safeDiscount);
  const amountPaid = round2(payments.reduce((s, p) => s + p.amount, 0));
  const balanceDue = round2(Math.max(0, grandTotal - amountPaid));

  let status: BillStatus = 'unpaid';
  if (isVoided) status = 'voided';
  else if (grandTotal > 0 && balanceDue <= 0.01) status = 'paid';
  else if (amountPaid > 0 && balanceDue > 0.01) status = 'partial';

  return { subtotal, taxTotal, grandTotal, amountPaid, balanceDue, status };
}
