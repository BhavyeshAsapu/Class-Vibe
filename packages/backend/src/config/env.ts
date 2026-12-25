import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.join(__dirname, '../../.env') });

const optionalNonEmpty = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    schema.optional()
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().default('5000').transform(Number),
  
  // Database
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  
  // Redis
  REDIS_URL: z.string().default('redis://localhost:6379'),
  
  // JWT/Auth
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  
  // Session
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 chars'),
  
  // Email — Resend
  RESEND_API_KEY: z.string().optional(), // required for actual email delivery
  MAIL_FROM: z.string().default('onboarding@resend.dev'),
  // Legacy SMTP fields kept for backward compatibility (unused when Resend is active)
  EMAIL_FROM: z.string().email().default('noreply@classvibe.app'),
  EMAIL_FROM_NAME: z.string().default('ClassVibe'),
  
  // File Storage
  STORAGE_PROVIDER: z.enum(['local', 's3', 'gcs']).default('local'),
  STORAGE_LOCAL_PATH: z.string().default('./uploads'),
  AWS_REGION: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  AWS_S3_BUCKET: z.string().optional(),
  
  // Initial Admin
  INITIAL_ADMIN_EMAIL: z.string().email().optional(),
  INITIAL_ADMIN_PASSWORD: z.string().min(12).optional(),
  
  // App / Routing
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  CORS_ORIGIN: optionalNonEmpty(z.string()),
  CORS_ORIGINS: optionalNonEmpty(z.string()),
  COOKIE_SAME_SITE: optionalNonEmpty(z.enum(['strict', 'lax', 'none'])),
  COOKIE_DOMAIN: optionalNonEmpty(z.string()),
  TRUST_PROXY_HOPS: optionalNonEmpty(z.coerce.number().int().min(0).max(5)),
  MAX_FILE_SIZE_MB: z.string().default('5').transform(Number),
  
  // Message Expiry Default (hours)
  DEFAULT_MESSAGE_EXPIRY_HOURS: z.string().default('24').transform(Number),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('❌ Invalid environment variables:');
  console.error(parsedEnv.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = parsedEnv.data;

export const isDevelopment = config.NODE_ENV === 'development';
export const isProduction = config.NODE_ENV === 'production';
export const isTest = config.NODE_ENV === 'test';

const EXPLICIT_ALLOWED_ORIGINS = ['https://classvibe.bhavvi.dev'];
const DEV_ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

function normalizeOrigin(value: string): string | null {
  const trimmed = value
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim()
    .replace(/\/+$/, '');
  if (!trimmed || trimmed === '*') return null;

  // Ensure configured bare hostnames (e.g. classvibe.bhavvi.dev) get a scheme
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)
      ? `http://${trimmed}`
      : `https://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || parsed.hostname.includes('*')) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getAllowedOrigins(): string[] {
  const raw = [config.FRONTEND_URL, config.CORS_ORIGIN, config.CORS_ORIGINS]
    .filter(Boolean)
    .join(',');

  const configured = raw
    .split(',')
    .map(normalizeOrigin)
    .filter((origin): origin is string => Boolean(origin));

  const origins = [
    ...EXPLICIT_ALLOWED_ORIGINS,
    ...(config.NODE_ENV !== 'production' ? DEV_ALLOWED_ORIGINS : []),
    ...configured,
  ];

  return Array.from(new Set(origins));
}

export function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '').toLowerCase();
  return getAllowedOrigins().includes(normalized);
}
