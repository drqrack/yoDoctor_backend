import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1).optional(),
  NEXTAUTH_URL: z.string().url().optional(),
  NEXTAUTH_SECRET: z.string().min(1).optional(),
  STUDIO_TIMEZONE: z.string().default("Africa/Accra"),
  STUDIO_NAME: z.string().default("yo Dr."),
  STUDIO_PRODUCER_NAME: z.string().default("Dr. Crack"),
  STUDIO_ADDRESS: z.string().default("Accra, Ghana"),
  BOOKING_HOLD_MINUTES: z.coerce.number().int().positive().default(15),
  SLOT_STEP_MINUTES: z.coerce.number().int().positive().default(30),
  CANCELLATION_FREE_HOURS: z.coerce.number().nonnegative().default(48),
  ADMIN_NAME: z.string().default("Dr. Crack"),
  ADMIN_EMAIL: z.string().email().default("drcrack@yodr.studio"),
  ADMIN_PASSWORD: z.string().optional(),
  ADMIN_PHONE: z.string().default("+233000000000"),
  PAYSTACK_DEMO_MODE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  PAYSTACK_SECRET_KEY: z.string().optional(),
  PAYSTACK_PUBLIC_KEY: z.string().optional(),
  PAYSTACK_CALLBACK_URL: z.string().url().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("yo Dr. Studio <bookings@yodr.studio>"),
  EMAIL_LOGO_URL: z.string().url().optional(),
  CRON_SECRET: z.string().optional(),
  GOOGLE_CALENDAR_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  GOOGLE_CALENDAR_ID: z.string().default("primary"),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: z.string().optional(),
  UPSTASH_REDIS_REST_URL: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional()
});

export type AppEnv = z.infer<typeof envSchema>;

export function getEnv(): AppEnv {
  return envSchema.parse(process.env);
}

export function requireEnvVar(key: keyof AppEnv): string {
  const env = getEnv();
  const value = env[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}
