import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECURE: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  ALLOW_DEMO_ROLE_SWITCH: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  SEED_DEFAULT_PASSWORD: z.string().min(8).default('ChangeMe123!'),
});

const isProd = process.env.NODE_ENV === 'production';

const parsed = envSchema.safeParse({
  ...process.env,
  MONGODB_URI: process.env.MONGODB_URI ?? (isProd ? '' : 'mongodb://127.0.0.1:27017/medinest'),
  JWT_ACCESS_SECRET:
    process.env.JWT_ACCESS_SECRET ??
    (isProd ? '' : 'dev-only-access-secret-minimum-32-chars-local'),
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET ??
    (isProd ? '' : 'dev-only-refresh-secret-minimum-32-chars-local'),
});

if (!parsed.success) {
  console.error('Invalid server environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

// Production fail-closed security guards
if (parsed.data.NODE_ENV === 'production') {
  const weakPatterns = ['replace-with', 'dev-only', 'changeme', 'secret'];
  const accessLower = parsed.data.JWT_ACCESS_SECRET.toLowerCase();
  const refreshLower = parsed.data.JWT_REFRESH_SECRET.toLowerCase();
  if (
    weakPatterns.some((p) => accessLower.includes(p)) ||
    weakPatterns.some((p) => refreshLower.includes(p))
  ) {
    console.error('[security] Refusing to start in production with placeholder JWT secrets.');
    process.exit(1);
  }
  if (parsed.data.JWT_ACCESS_SECRET === parsed.data.JWT_REFRESH_SECRET) {
    console.error('[security] JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct.');
    process.exit(1);
  }
  if (parsed.data.ALLOW_DEMO_ROLE_SWITCH) {
    console.error('[security] ALLOW_DEMO_ROLE_SWITCH must be false in production.');
    process.exit(1);
  }
  if (!parsed.data.COOKIE_SECURE) {
    console.warn('[security] WARNING: COOKIE_SECURE=false in production. Set true on HTTPS!');
  }
}

export const env = parsed.data;
export const corsOrigins = env.CORS_ORIGIN.split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);
