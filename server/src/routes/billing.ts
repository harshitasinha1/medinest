import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { BillModel, EncounterModel, recordAudit } from '../db/models.js';
import { computeBillTotals } from '../domain/clinic.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { idempotencyMiddleware } from '../middleware/idempotency.js';
import { AppError, buildPagination, listEnvelope } from '../utils/http.js';

export const billingRouter = Router();

billingRouter.get(
  '/bills',
  requireAuth,
  requirePermission('billing:read'),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = buildPagination(req.query.page, req.query.limit, 200);
    const filter: Record<string, unknown> = {};
    if (req.user!.role === 'patient') {
      filter.patientId = req.user!.linkedPatientId ?? '__none__';
    } else if (typeof req.query.patientId === 'string') {
      filter.patientId = req.query.patientId;
    }
    if (typeof req.query.status === 'string' && req.query.status) {
      filter.status = req.query.status;
    }

    const [items, total] = await Promise.all([
      BillModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      BillModel.countDocuments(filter),
    ]);
    res.json(listEnvelope(items.map((b) => b.toJSON()), page, limit, total));
  })
);

billingRouter.get(
  '/bills/:id',
  requireAuth,
  requirePermission('billing:read'),
  asyncHandler(async (req, res) => {
    const bill = await BillModel.findById(req.params.id);
    if (!bill) throw new AppError(404, 'BILL_NOT_FOUND', 'Bill not found.');
    if (req.user!.role === 'patient' && bill.patientId !== req.user!.linkedPatientId) {
      throw new AppError(403, 'FORBIDDEN', 'Patients can only view their own bills.');
    }
    res.json({ data: bill.toJSON() });
  })
);

const paymentBody = z.object({
  amount: z.number().min(0),
  method: z.enum(['cash', 'upi', 'card', 'other']),
  reference: z.string().optional(),
  discountAmount: z.number().min(0).optional(),
  discountReason: z.string().optional(),
});

billingRouter.post(
  '/bills/:id/payments',
  requireAuth,
  requirePermission('billing:collect'),
  idempotencyMiddleware,
  asyncHandler(async (req, res) => {
    const input = paymentBody.parse(req.body);
    const bill = await BillModel.findById(req.params.id);
    if (!bill) throw new AppError(404, 'BILL_NOT_FOUND', 'Bill not found.');
    if (bill.status === 'voided') {
      throw new AppError(422, 'BILL_VOIDED', 'Cannot collect payment on a voided bill.');
    }

    if (input.discountAmount !== undefined) {
      if (input.discountAmount > 0 && !input.discountReason?.trim()) {
        throw new AppError(400, 'DISCOUNT_REASON_REQUIRED', 'Enter a reason when applying a discount.');
      }
      bill.discountAmount = input.discountAmount;
      bill.discountReason = input.discountReason;
    }

    if (input.amount > 0) {
      bill.payments.push({
        id: `pay-${crypto.randomUUID().slice(0, 8)}`,
        amount: input.amount,
        method: input.method,
        reference: input.reference,
        paidAt: new Date().toISOString(),
        recordedBy: req.user!.name,
      });
    }

    const totals = computeBillTotals(bill.items, bill.payments, bill.discountAmount, false);
    Object.assign(bill, totals, { version: bill.version + 1 });
    bill.markModified('payments');
    await bill.save();

    if (bill.status === 'paid') {
      const enc = await EncounterModel.findById(bill.encounterId);
      if (enc && enc.status === 'ready_to_bill') {
        enc.status = 'completed';
        enc.completedAt = new Date().toISOString();
        enc.version += 1;
        await enc.save();
      }
    }

    await recordAudit(
      req.user!,
      'bill.paid',
      'bill',
      String(bill._id),
      `Collected ₹${input.amount} via ${input.method.toUpperCase()} on ${bill.invoiceNo}`
    );
    res.json({ data: bill.toJSON() });
  })
);

billingRouter.post(
  '/bills/:id/void',
  requireAuth,
  requirePermission('billing:void'),
  asyncHandler(async (req, res) => {
    const { reason } = z.object({ reason: z.string().min(3, 'Void reason required.') }).parse(req.body);
    const bill = await BillModel.findById(req.params.id);
    if (!bill) throw new AppError(404, 'BILL_NOT_FOUND', 'Bill not found.');
    if (bill.status === 'voided') {
      throw new AppError(422, 'ALREADY_VOIDED', 'Bill is already voided.');
    }

    bill.voidReason = reason;
    bill.voidedAt = new Date().toISOString();
    const totals = computeBillTotals(bill.items, bill.payments, bill.discountAmount, true);
    Object.assign(bill, totals, { version: bill.version + 1 });
    await bill.save();

    await recordAudit(req.user!, 'bill.voided', 'bill', String(bill._id), `Voided ${bill.invoiceNo}: ${reason}`);
    res.json({ data: bill.toJSON() });
  })
);
