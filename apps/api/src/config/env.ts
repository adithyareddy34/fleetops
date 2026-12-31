import { z } from 'zod';
import dotenv from 'dotenv';

// Load .env from root and local
dotenv.config({ path: '../../.env' });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DATABASE_URL: z.string().url().default('postgresql://fleetops_user:fleetops_pass@localhost:5439/fleetops_db'),
  TEST_DATABASE_URL: z.string().url().default('postgresql://fleetops_user:fleetops_pass@localhost:5439/fleetops_test_db'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters').default('super_secret_fleetops_production_key_32_chars_min'),
  COOKIE_SECRET: z.string().min(32, 'COOKIE_SECRET must be at least 32 characters').default('super_secret_fleetops_cookie_key_32_chars_min'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  AI_SERVICE_URL: z.string().url().default('http://127.0.0.1:8000'),
  AI_INTERNAL_SERVICE_KEY: z
    .string({ required_error: 'Set AI_INTERNAL_SERVICE_KEY to a non-empty value' })
    .refine((value) => value.trim().length > 0, 'Set AI_INTERNAL_SERVICE_KEY to a non-empty value'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment configuration:', JSON.stringify(parsed.error.format(), null, 2));
  process.exit(1);
}

export const env = parsed.data;
export type Env = z.infer<typeof envSchema>;
