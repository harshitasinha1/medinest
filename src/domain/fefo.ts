import { differenceInCalendarDays, parseISO, startOfDay } from 'date-fns';
import type { Medicine, MedicineBatch } from '@/types/models';

export type ExpiryTier = 'expired' | 'urgent_30' | 'warning_90' | 'healthy';

export function daysUntilExpiry(expiryDate: string, today = new Date()): number {
  return differenceInCalendarDays(startOfDay(parseISO(expiryDate)), startOfDay(today));
}

export function getExpiryTier(
  expiryDate: string,
  urgentDays = 30,
  warningDays = 90,
  today = new Date()
): ExpiryTier {
  const days = daysUntilExpiry(expiryDate, today);
  if (days < 0) return 'expired';
  if (days <= urgentDays) return 'urgent_30';
  if (days <= warningDays) return 'warning_90';
  return 'healthy';
}

export function sortBatchesFEFO(
  batches: MedicineBatch[],
  includeExpired = false,
  today = new Date()
): MedicineBatch[] {
  return [...batches]
    .filter((b) => (includeExpired ? true : daysUntilExpiry(b.expiryDate, today) >= 0))
    .filter((b) => b.quantityOnHand > 0)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

export interface FefoSuggestion {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  unitPrice: number;
  available: number;
  suggestedQty: number;
}

/**
 * Pure FEFO allocation helper — reusable verbatim on Node/Express backend.
 * Splits a requested quantity across earliest-expiring valid batches.
 */
export function suggestFefoAllocation(
  batches: MedicineBatch[],
  requestedQty: number,
  today = new Date()
): { allocations: FefoSuggestion[]; shortage: number } {
  const sorted = sortBatchesFEFO(batches, false, today);
  let remaining = Math.max(0, requestedQty);
  const allocations: FefoSuggestion[] = [];

  for (const batch of sorted) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, batch.quantityOnHand);
    if (take > 0) {
      allocations.push({
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        unitPrice: batch.unitPrice,
        available: batch.quantityOnHand,
        suggestedQty: take,
      });
      remaining -= take;
    }
  }

  return { allocations, shortage: remaining };
}

export function getMedicineAvailableStock(
  medicineId: string,
  batches: MedicineBatch[],
  today = new Date()
): number {
  return batches
    .filter((b) => b.medicineId === medicineId && daysUntilExpiry(b.expiryDate, today) >= 0)
    .reduce((sum, b) => sum + b.quantityOnHand, 0);
}

export interface InventoryAlertsSummary {
  lowStock: Array<{ medicine: Medicine; availableStock: number }>;
  expiring30: Array<{ batch: MedicineBatch; medicine?: Medicine; daysLeft: number }>;
  expiring90: Array<{ batch: MedicineBatch; medicine?: Medicine; daysLeft: number }>;
  expired: Array<{ batch: MedicineBatch; medicine?: Medicine; daysLeft: number }>;
}

export function computeInventoryAlerts(
  medicines: Medicine[],
  batches: MedicineBatch[],
  urgentDays = 30,
  warningDays = 90,
  today = new Date()
): InventoryAlertsSummary {
  const medMap = new Map(medicines.map((m) => [m.id, m]));

  const lowStock = medicines
    .filter((m) => m.active)
    .map((medicine) => ({
      medicine,
      availableStock: getMedicineAvailableStock(medicine.id, batches, today),
    }))
    .filter((x) => x.availableStock <= x.medicine.lowStockThreshold)
    .sort((a, b) => a.availableStock - b.availableStock);

  const expiring30: InventoryAlertsSummary['expiring30'] = [];
  const expiring90: InventoryAlertsSummary['expiring90'] = [];
  const expired: InventoryAlertsSummary['expired'] = [];

  for (const batch of batches) {
    if (batch.quantityOnHand <= 0) continue;
    const daysLeft = daysUntilExpiry(batch.expiryDate, today);
    const medicine = medMap.get(batch.medicineId);
    if (daysLeft < 0) expired.push({ batch, medicine, daysLeft });
    else if (daysLeft <= urgentDays) expiring30.push({ batch, medicine, daysLeft });
    else if (daysLeft <= warningDays) expiring90.push({ batch, medicine, daysLeft });
  }

  expired.sort((a, b) => a.daysLeft - b.daysLeft);
  expiring30.sort((a, b) => a.daysLeft - b.daysLeft);
  expiring90.sort((a, b) => a.daysLeft - b.daysLeft);

  return { lowStock, expiring30, expiring90, expired };
}
