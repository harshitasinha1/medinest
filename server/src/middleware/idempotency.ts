import type { NextFunction, Request, Response } from 'express';
import { IdempotencyModel } from '../db/models.js';

/**
 * Prevents duplicate bookings, batch deductions, or double payments when clients retry.
 */
export async function idempotencyMiddleware(req: Request, res: Response, next: NextFunction) {
  const key = req.headers['idempotency-key'];
  if (typeof key !== 'string' || !key.trim()) {
    next();
    return;
  }

  const cleanKey = `${req.method}:${req.path}:${key.trim()}`;
  try {
    const existing = await IdempotencyModel.findOne({ key: cleanKey }).lean();
    if (existing) {
      res.setHeader('X-Idempotent-Replay', 'true');
      res.status(existing.statusCode).json(existing.responseBody);
      return;
    }
  } catch {
    next();
    return;
  }

  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      void IdempotencyModel.create({
        key: cleanKey,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        responseBody: body,
      }).catch(() => {});
    }
    return origJson(body);
  }) as Response['json'];

  next();
}
