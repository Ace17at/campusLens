const { z } = require('zod');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  CLIENT_URL: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  TRUST_PROXY: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true' || v === '1')
    .default(false),

  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/campuslens'),
  USE_ATLAS_VECTOR_SEARCH: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true' || v === '1')
    .default(false),

  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('dev-access-secret-change-in-production-32chars'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('dev-refresh-secret-change-in-production-32chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  ALLOWED_EMAIL_DOMAIN: z.string().optional().default(''),

  ML_SERVICE_URL: z.string().url().default('http://127.0.0.1:7860'),
  ML_API_KEY: z.string().min(1).default('dev-ml-api-key'),
  ML_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  ML_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

  MATCH_WEIGHT_IMAGE: z.coerce.number().min(0).max(1).default(0.55),
  MATCH_WEIGHT_TEXT: z.coerce.number().min(0).max(1).default(0.3),
  MATCH_WEIGHT_CATEGORY: z.coerce.number().min(0).max(1).default(0.1),
  MATCH_WEIGHT_ZONE: z.coerce.number().min(0).max(1).default(0.05),
  CLIP_SIM_MIN: z.coerce.number().min(-1).max(1).default(0.65),
  CLIP_SIM_MAX: z.coerce.number().min(-1).max(1).default(0.98),
  MATCH_STRONG_THRESHOLD: z.coerce.number().min(0).max(1).default(0.7),
  MATCH_POSSIBLE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.55),

  CLAIM_SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.6),
  CLAIM_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
  ITEM_EXPIRY_DAYS: z.coerce.number().int().positive().default(30),

  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),

  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().default('CampusLens <noreply@campuslens.local>'),
});

function loadEnv(overrides = {}) {
  const merged = { ...process.env, ...overrides };
  const parsed = envSchema.safeParse(merged);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  const data = parsed.data;
  if (data.NODE_ENV === 'production') {
    if (
      data.JWT_ACCESS_SECRET.startsWith('dev-') ||
      data.JWT_REFRESH_SECRET.startsWith('dev-')
    ) {
      throw new Error('Production JWT secrets must not use dev defaults');
    }
  }
  return {
    ...data,
    allowedOrigins: data.CLIENT_URL.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    hasCloudinary: Boolean(
      data.CLOUDINARY_CLOUD_NAME && data.CLOUDINARY_API_KEY && data.CLOUDINARY_API_SECRET,
    ),
    hasSmtp: Boolean(data.SMTP_HOST && data.SMTP_USER && data.SMTP_PASS),
  };
}

const env = loadEnv();

module.exports = { env, loadEnv, envSchema };
