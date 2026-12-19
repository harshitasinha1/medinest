import bcrypt from 'bcryptjs';
import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { z } from 'zod';
import { format } from 'date-fns';
import { env } from '../config/env.js';
import { AuditLogModel, ClinicConfigModel, EncounterModel, PatientModel, UserModel, nextSeq, recordAudit } from '../db/models.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth, requirePermission, requireRole } from '../middleware/auth.js';
import { AppError, buildPagination, listEnvelope } from '../utils/http.js';
import { hashToken, signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/tokens.js';

export const authAndClinicRouter = Router();

const REFRESH_COOKIE = 'medinest_refresh';

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Try again shortly.' } },
});

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SECURE ? 'none' : 'lax',
    maxAge: env.JWT_REFRESH_EXPIRES_DAYS * 86400 * 1000,
    path: '/api/v1/auth',
  });
}

async function issueSessionForUser(userDoc: InstanceType<typeof UserModel>, res: Response) {
  const access = signAccessToken({
    sub: String(userDoc._id),
    role: userDoc.role,
    name: userDoc.name,
    email: userDoc.email,
    linkedPatientId: userDoc.linkedPatientId ?? undefined,
  });
  const refresh = signRefreshToken(String(userDoc._id));
  userDoc.refreshTokenHash = refresh.tokenHash;
  await userDoc.save();
  setRefreshCookie(res, refresh.token);

  return {
    accessToken: access.token,
    user: userDoc.toJSON(),
    expiresAt: access.expiresAt,
  };
}

/* ---------------- Health Check ---------------- */
authAndClinicRouter.get('/health', (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'ok' : 'degraded',
    dbState: mongoose.connection.readyState,
    uptimeSec: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

/* ---------------- Auth ---------------- */
const loginBody = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

authAndClinicRouter.post(
  '/auth/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = loginBody.parse(req.body);
    const user = await UserModel.findOne({ email: email.toLowerCase(), active: true });
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }
    const session = await issueSessionForUser(user, res);
    res.json({ data: session });
  })
);

authAndClinicRouter.post(
  '/auth/refresh',
  asyncHandler(async (req, res) => {
    const raw = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!raw) throw new AppError(401, 'NO_REFRESH_TOKEN', 'Refresh session not found.');
    let sub: string;
    try {
      sub = verifyRefreshToken(raw).sub;
    } catch {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token expired or invalid.');
    }
    const user = await UserModel.findOne({ _id: sub, active: true });
    if (!user || !user.refreshTokenHash || user.refreshTokenHash !== hashToken(raw)) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Session revoked. Please sign in again.');
    }
    const session = await issueSessionForUser(user, res);
    res.json({ data: session });
  })
);

authAndClinicRouter.post(
  '/auth/demo-switch',
  asyncHandler(async (req, res) => {
    if (!env.ALLOW_DEMO_ROLE_SWITCH) {
      throw new AppError(403, 'DEMO_SWITCH_DISABLED', 'Demo role switching is disabled in production.');
    }
    const { role } = z.object({ role: z.enum(['patient', 'doctor', 'pharmacy', 'admin']) }).parse(req.body);
    const user = await UserModel.findOne({ role, active: true });
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', `No active ${role} account found.`);
    const session = await issueSessionForUser(user, res);
    res.json({ data: session });
  })
);

authAndClinicRouter.post(
  '/auth/logout',
  asyncHandler(async (req, res) => {
    const raw = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (raw) {
      await UserModel.updateOne({ refreshTokenHash: hashToken(raw) }, { $set: { refreshTokenHash: null } });
    }
    res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
    res.status(204).send();
  })
);

authAndClinicRouter.get(
  '/auth/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await UserModel.findOne({ _id: req.user!.id, active: true });
    if (!user) throw new AppError(401, 'ACCOUNT_INACTIVE', 'Account is inactive or removed.');
    res.json({ data: user.toJSON() });
  })
);

const registerBody = z.object({
  name: z.string().min(2, 'Full name is required'),
  email: z.string().email('Valid email required'),
  phone: z.string().min(8, 'Valid phone number required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  gender: z.enum(['female', 'male', 'other']).default('female'),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
});

authAndClinicRouter.post(
  '/auth/register',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const input = registerBody.parse(req.body);
    const exists = await UserModel.findOne({ email: input.email.toLowerCase() });
    if (exists) {
      throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
    }
    const uhidSeq = await nextSeq('uhid', 1001);
    const patient = await PatientModel.create({
      uhid: `MN-${uhidSeq}`,
      name: input.name.trim(),
      phone: input.phone.trim(),
      email: input.email.toLowerCase(),
      gender: input.gender,
      dob: input.dob,
      allergies: [],
      chronicConditions: [],
    });
    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await UserModel.create({
      email: input.email.toLowerCase(),
      passwordHash,
      name: input.name.trim(),
      role: 'patient',
      phone: input.phone.trim(),
      linkedPatientId: String(patient._id),
      active: true,
    });
    const session = await issueSessionForUser(user, res);
    res.status(201).json({ data: session });
  })
);

authAndClinicRouter.post(
  '/auth/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = z
      .object({
        currentPassword: z.string().min(4),
        newPassword: z.string().min(8, 'New password must be at least 8 characters'),
      })
      .parse(req.body);

    const user = await UserModel.findById(req.user!.id);
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'Account not found.');
    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) throw new AppError(401, 'INVALID_PASSWORD', 'Current password is incorrect.');

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.refreshTokenHash = null; // force re-auth on other devices
    await user.save();
    res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
    res.json({ data: { changed: true } });
  })
);

/* ---------------- Staff Management ---------------- */
const createStaffBody = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(8),
  role: z.enum(['doctor', 'pharmacy', 'admin']),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  credentials: z.string().optional(),
  specialization: z.string().optional(),
});

authAndClinicRouter.post(
  '/staff',
  requireAuth,
  requirePermission('staff:manage'),
  asyncHandler(async (req, res) => {
    const input = createStaffBody.parse(req.body);
    const exists = await UserModel.findOne({ email: input.email.toLowerCase() });
    if (exists) throw new AppError(409, 'EMAIL_TAKEN', 'Staff email is already registered.');
    const passwordHash = await bcrypt.hash(input.password, 12);
    const staff = await UserModel.create({
      name: input.name.trim(),
      email: input.email.toLowerCase(),
      phone: input.phone.trim(),
      role: input.role,
      passwordHash,
      credentials: input.credentials,
      specialization: input.specialization,
      active: true,
    });
    res.status(201).json({ data: staff.toJSON() });
  })
);
authAndClinicRouter.get(
  '/staff',
  requireAuth,
  requirePermission('staff:manage'),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = buildPagination(req.query.page, req.query.limit);
    const filter = { role: { $ne: 'patient' } };
    const [items, total] = await Promise.all([
      UserModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      UserModel.countDocuments(filter),
    ]);
    res.json(listEnvelope(items.map((u) => u.toJSON()), page, limit, total));
  })
);

authAndClinicRouter.patch(
  '/staff/:id/toggle-active',
  requireAuth,
  requirePermission('staff:manage'),
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.params.id);
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'Staff member not found.');
    if (String(user._id) === req.user!.id) {
      throw new AppError(422, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own admin account.');
    }
    user.active = !user.active;
    if (!user.active) user.refreshTokenHash = null;
    await user.save();
    res.json({ data: user.toJSON() });
  })
);

/* ---------------- Clinic Runtime Settings & Live Doctor Status ---------------- */
async function getOrCreateClinicConfig() {
  let cfg = await ClinicConfigModel.findById('singleton');
  if (!cfg) cfg = await ClinicConfigModel.create({ _id: 'singleton' });
  return cfg;
}

authAndClinicRouter.get(
  '/clinic/settings',
  asyncHandler(async (_req, res) => {
    const cfg = await getOrCreateClinicConfig();
    const { _id: _i, doctorStatus: _d, ...settings } = cfg.toObject();
    res.json({ data: settings });
  })
);

const updateSettingsBody = z.object({
  clinicName: z.string().min(2).optional(),
  tagline: z.string().min(2).optional(),
  doctorName: z.string().min(2).optional(),
  doctorCredentials: z.string().min(2).optional(),
  phone: z.string().min(6).optional(),
  email: z.string().email().optional(),
  address: z.string().min(4).optional(),
  newConsultationFee: z.number().min(0).optional(),
  followUpFee: z.number().min(0).optional(),
  priorityFee: z.number().min(0).optional(),
  pharmacyTaxRate: z.number().min(0).max(0.5).optional(),
  avgMinutesPerPatient: z.number().int().min(3).max(60).optional(),
  lowStockThreshold: z.number().int().min(1).optional(),
  expiryUrgentDays: z.number().int().min(1).optional(),
  expiryWarningDays: z.number().int().min(7).optional(),
});

authAndClinicRouter.patch(
  '/clinic/settings',
  requireAuth,
  requirePermission('settings:manage'),
  asyncHandler(async (req, res) => {
    const patch = updateSettingsBody.parse(req.body);
    const cfg = await ClinicConfigModel.findByIdAndUpdate(
      'singleton',
      { $set: patch },
      { new: true, upsert: true }
    );
    const { _id: _i, doctorStatus: _d, ...settings } = cfg.toObject();
    res.json({ data: settings });
  })
);

authAndClinicRouter.get(
  '/clinic/doctor-status',
  asyncHandler(async (_req, res) => {
    const cfg = await getOrCreateClinicConfig();
    res.json({ data: cfg.doctorStatus });
  })
);

/**
 * Privacy-safe public queue projection for Home Page Pulse card & TV Display.
 * Exposes ONLY token numbers, first name + last initial, status, and wait parameters.
 */
authAndClinicRouter.get(
  '/clinic/public-queue',
  asyncHandler(async (_req, res) => {
    const cfg = await getOrCreateClinicConfig();
    const today = format(new Date(), 'yyyy-MM-dd');
    const encounters = await EncounterModel.find({
      scheduledDate: today,
      status: { $in: ['in_consultation', 'waiting', 'checked_in', 'booked'] },
    })
      .sort({ tokenNo: 1 })
      .lean();

    const patientIds = [...new Set(encounters.map((e) => e.patientId))];
    const patients = await PatientModel.find({ _id: { $in: patientIds } })
      .select('name')
      .lean();
    const nameMap = new Map(
      patients.map((p) => {
        const parts = p.name.trim().split(/\s+/);
        const masked = parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
        return [String(p._id), masked];
      })
    );

    const sorted = [...encounters].sort((a, b) => {
      if (a.status === 'in_consultation' && b.status !== 'in_consultation') return -1;
      if (b.status === 'in_consultation' && a.status !== 'in_consultation') return 1;
      if (a.priority && !b.priority) return -1;
      if (b.priority && !a.priority) return 1;
      return a.tokenNo - b.tokenNo;
    });

    const delayMin =
      cfg.doctorStatus === 'delayed_15'
        ? 15
        : cfg.doctorStatus === 'delayed_30'
          ? 30
          : cfg.doctorStatus === 'paused'
            ? 20
            : 0;

    const entries = sorted.map((e, idx) => ({
      id: String(e._id),
      tokenNo: e.tokenNo,
      displayName: nameMap.get(e.patientId) ?? 'Patient',
      status: e.status,
      priority: e.priority,
      slotTime: e.slotTime,
      estWaitMinutes: e.status === 'in_consultation' ? 0 : idx * cfg.avgMinutesPerPatient + delayMin,
    }));

    res.json({
      data: {
        doctorStatus: cfg.doctorStatus,
        doctorName: cfg.doctorName,
        doctorCredentials: cfg.doctorCredentials,
        avgMinutesPerPatient: cfg.avgMinutesPerPatient,
        current: entries.find((e) => e.status === 'in_consultation') ?? null,
        nextThree: entries.filter((e) => e.status !== 'in_consultation').slice(0, 3),
        waitingCount: entries.filter((e) => e.status !== 'in_consultation').length,
        totalActive: entries.length,
      },
    });
  })
);

authAndClinicRouter.patch(
  '/clinic/doctor-status',
  requireAuth,
  requireRole('doctor', 'admin'),
  asyncHandler(async (req, res) => {
    const { status } = z
      .object({ status: z.enum(['on_time', 'delayed_15', 'delayed_30', 'paused']) })
      .parse(req.body);
    await ClinicConfigModel.findByIdAndUpdate(
      'singleton',
      { $set: { doctorStatus: status } },
      { new: true, upsert: true }
    );
    await recordAudit(
      req.user!,
      'doctor.status_changed',
      'doctor',
      req.user!.id,
      `Doctor status set to ${status}`
    );
    res.json({ data: status });
  })
);

/* ---------------- Audit Log ---------------- */
authAndClinicRouter.get(
  '/audit-logs',
  requireAuth,
  requirePermission('audit:read'),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = buildPagination(req.query.page, req.query.limit, 200);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const filter = search
      ? {
          $or: [
            { action: { $regex: search, $options: 'i' } },
            { actorName: { $regex: search, $options: 'i' } },
            { summary: { $regex: search, $options: 'i' } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      AuditLogModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      AuditLogModel.countDocuments(filter),
    ]);
    res.json(listEnvelope(items.map((a) => a.toJSON()), page, limit, total));
  })
);
