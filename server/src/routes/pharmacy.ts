import crypto from 'node:crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { canUseTransactions } from '../db/connection.js';
import {
  BillModel,
  ClinicConfigModel,
  EncounterModel,
  MedicineBatchModel,
  MedicineModel,
  PrescriptionModel,
  nextSeq,
  recordAudit,
} from '../db/models.js';
import { computeBillTotals, computeLineAmounts, daysUntilExpiry } from '../domain/clinic.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { idempotencyMiddleware } from '../middleware/idempotency.js';
import { AppError, buildPagination, listEnvelope } from '../utils/http.js';

export const pharmacyRouter = Router();

/* ---------------- Inventory ---------------- */
pharmacyRouter.get(
  '/inventory/medicines',
  requireAuth,
  requirePermission('inventory:read'),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = buildPagination(req.query.page, req.query.limit, 200);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const filter = search
      ? {
          $or: [
            { name: { $regex: search, $options: 'i' } },
            { genericName: { $regex: search, $options: 'i' } },
            { category: { $regex: search, $options: 'i' } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      MedicineModel.find(filter).sort({ name: 1 }).skip(skip).limit(limit),
      MedicineModel.countDocuments(filter),
    ]);
    res.json(listEnvelope(items.map((m) => m.toJSON()), page, limit, total));
  })
);

pharmacyRouter.get(
  '/inventory/batches',
  requireAuth,
  requirePermission('inventory:read'),
  asyncHandler(async (req, res) => {
    const filter =
      typeof req.query.medicineId === 'string' && req.query.medicineId
        ? { medicineId: req.query.medicineId }
        : {};
    const items = await MedicineBatchModel.find(filter).sort({ expiryDate: 1 });
    res.json(listEnvelope(items.map((b) => b.toJSON()), 1, items.length || 1, items.length));
  })
);

const addMedicineBody = z.object({
  name: z.string().min(2),
  genericName: z.string().min(2),
  category: z.string().min(2),
  form: z.enum(['tablet', 'capsule', 'syrup', 'drops', 'injection', 'ointment']).default('tablet'),
  strength: z.string().min(1),
  unit: z.string().min(1).default('tab'),
  lowStockThreshold: z.number().int().min(1).default(20),
  allergyTags: z.array(z.string()).default([]),
});

pharmacyRouter.post(
  '/inventory/medicines',
  requireAuth,
  requirePermission('inventory:write'),
  asyncHandler(async (req, res) => {
    const input = addMedicineBody.parse(req.body);
    const med = await MedicineModel.create({ ...input, active: true });
    await recordAudit(
      req.user!,
      'stock.adjusted',
      'batch',
      String(med._id),
      `Added medicine to catalog: ${med.name} (${med.genericName})`
    );
    res.status(201).json({ data: med.toJSON() });
  })
);

const addBatchBody = z.object({
  medicineId: z.string().min(1),
  batchNumber: z.string().min(2),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  unitPrice: z.number().positive(),
  costPrice: z.number().min(0),
  quantityOnHand: z.number().int().positive(),
  supplier: z.string().min(2),
});

pharmacyRouter.post(
  '/inventory/batches',
  requireAuth,
  requirePermission('inventory:write'),
  asyncHandler(async (req, res) => {
    const input = addBatchBody.parse(req.body);
    const med = await MedicineModel.findById(input.medicineId);
    if (!med) throw new AppError(404, 'MEDICINE_NOT_FOUND', 'Medicine not found.');

    const batch = await MedicineBatchModel.create({ ...input, version: 1 });
    await recordAudit(
      req.user!,
      'stock.adjusted',
      'batch',
      String(batch._id),
      `Received batch ${batch.batchNumber} (+${batch.quantityOnHand}) for ${med.name}`
    );
    res.status(201).json({ data: batch.toJSON() });
  })
);

pharmacyRouter.patch(
  '/inventory/batches/:id/adjust',
  requireAuth,
  requirePermission('inventory:write'),
  asyncHandler(async (req, res) => {
    const { delta, reason } = z
      .object({ delta: z.number().int().refine((v) => v !== 0), reason: z.string().min(2) })
      .parse(req.body);

    // Atomic conditional update so stock can NEVER go negative under concurrent requests
    const query =
      delta < 0
        ? { _id: req.params.id, quantityOnHand: { $gte: Math.abs(delta) } }
        : { _id: req.params.id };

    const updated = await MedicineBatchModel.findOneAndUpdate(
      query,
      { $inc: { quantityOnHand: delta, version: 1 } },
      { new: true }
    );
    if (!updated) {
      const exists = await MedicineBatchModel.exists({ _id: req.params.id });
      if (!exists) throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found.');
      throw new AppError(409, 'INSUFFICIENT_BATCH_STOCK', 'Stock quantity cannot drop below 0.');
    }

    await recordAudit(
      req.user!,
      'stock.adjusted',
      'batch',
      String(updated._id),
      `Adjusted ${updated.batchNumber} by ${delta >= 0 ? `+${delta}` : delta} (${reason})`
    );
    res.json({ data: updated.toJSON() });
  })
);

/* ---------------- Atomic FEFO Dispense + Billing ---------------- */
const dispenseBody = z.object({
  lines: z.array(
    z.object({
      prescriptionItemId: z.string().min(1),
      medicineId: z.string().min(1),
      allocations: z.array(
        z.object({
          batchId: z.string().min(1),
          quantity: z.number().int().min(1),
        })
      ),
    })
  ),
});

pharmacyRouter.post(
  '/pharmacy/dispense/:prescriptionId',
  requireAuth,
  requirePermission('pharmacy:dispense'),
  idempotencyMiddleware,
  asyncHandler(async (req, res) => {
    const { lines } = dispenseBody.parse(req.body);
    const useTx = canUseTransactions();
    const session = useTx ? await mongoose.startSession() : undefined;

    try {
      if (session) session.startTransaction();

      const rx = await PrescriptionModel.findById(req.params.prescriptionId, null, { session });
      if (!rx) throw new AppError(404, 'RX_NOT_FOUND', 'Prescription not found.');

      const cfg = (await ClinicConfigModel.findById('singleton', null, { session })) ?? {
        pharmacyTaxRate: 0.05,
        newConsultationFee: 600,
      };

      const enc = await EncounterModel.findById(rx.encounterId, null, { session });
      let bill = await BillModel.findOne(
        { encounterId: rx.encounterId, status: { $ne: 'voided' } },
        null,
        { session }
      );

      if (!bill) {
        const calc = computeLineAmounts(1, cfg.newConsultationFee, 0);
        const line = {
          id: `bl-${crypto.randomUUID().slice(0, 8)}`,
          kind: 'consultation' as const,
          description: 'General Consultation',
          ...calc,
        };
        const seq = await nextSeq('invoice', 1001, session);
        const [created] = await BillModel.create(
          [
            {
              invoiceNo: `INV-${new Date().getFullYear()}-${seq}`,
              encounterId: rx.encounterId,
              patientId: rx.patientId,
              items: [line],
              payments: [],
              ...computeBillTotals([line], [], 0, false),
              version: 1,
            },
          ],
          { session }
        );
        bill = created;
      }

      for (const line of lines) {
        const rxItem = rx.items.find((i) => i.id === line.prescriptionItemId);
        if (!rxItem) continue;

        for (const alloc of line.allocations) {
          const check = await MedicineBatchModel.findById(alloc.batchId, null, { session });
          if (!check) throw new AppError(404, 'BATCH_NOT_FOUND', 'Selected batch not found.');
          if (daysUntilExpiry(check.expiryDate) < 0) {
            throw new AppError(
              422,
              'BATCH_EXPIRED',
              `Batch ${check.batchNumber} is expired and cannot be dispensed.`
            );
          }

          // Atomic conditional decrement (prevents overselling under concurrent requests!)
          const decremented = await MedicineBatchModel.findOneAndUpdate(
            { _id: alloc.batchId, quantityOnHand: { $gte: alloc.quantity } },
            { $inc: { quantityOnHand: -alloc.quantity, version: 1 } },
            { new: true, session }
          );
          if (!decremented) {
            throw new AppError(
              409,
              'INSUFFICIENT_BATCH_STOCK',
              `Insufficient stock in batch ${check.batchNumber}.`
            );
          }

          rxItem.dispensedQty += alloc.quantity;
          const calc = computeLineAmounts(alloc.quantity, decremented.unitPrice, cfg.pharmacyTaxRate);
          bill.items.push({
            id: `bl-${crypto.randomUUID().slice(0, 8)}`,
            kind: 'pharmacy',
            description: rxItem.medicineName,
            medicineId: rxItem.medicineId,
            batchNumber: decremented.batchNumber,
            ...calc,
          });

          await recordAudit(
            req.user!,
            'batch.dispensed',
            'batch',
            String(decremented._id),
            `Dispensed ${alloc.quantity}× ${rxItem.medicineName} (${decremented.batchNumber})`,
            undefined,
            session
          );
        }
      }

      const allComplete = rx.items.every((i) => i.dispensedQty >= i.prescribedQty);
      const anyDispensed = rx.items.some((i) => i.dispensedQty > 0);
      rx.status = allComplete ? 'dispensed' : anyDispensed ? 'partially_dispensed' : rx.status;
      rx.markModified('items');
      await rx.save({ session });

      const totals = computeBillTotals(bill.items, bill.payments, bill.discountAmount, false);
      Object.assign(bill, totals, { version: bill.version + 1 });
      bill.markModified('items');
      await bill.save({ session });

      if (enc) {
        enc.billId = String(bill._id);
        if (enc.status === 'sent_to_pharmacy') {
          enc.status = 'ready_to_bill';
          enc.version += 1;
        }
        await enc.save({ session });
      }

      if (session) await session.commitTransaction();
      res.json({ data: { prescription: rx.toJSON(), bill: bill.toJSON() } });
    } catch (err) {
      if (session) await session.abortTransaction();
      throw err;
    } finally {
      if (session) await session.endSession();
    }
  })
);
