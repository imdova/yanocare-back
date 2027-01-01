import { z } from 'zod';

const originList = z
  .string()
  .default('http://localhost:3000')
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.url()).min(1));

/** 32 random bytes in base64, from `openssl rand -base64 32`. */
const secretKey = z
  .string()
  .refine(
    (value) => Buffer.from(value, 'base64').length === 32,
    'Must be 32 random bytes in base64. Create one with: openssl rand -base64 32',
  );

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    MONGODB_URI: z.string().startsWith('mongodb'),
    CORS_ORIGINS: originList,
    /** Address of the website, used in links sent to patients. */
    SITE_URL: z.url().default('http://localhost:3000'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
    AUTH_SECRET: secretKey,
    FILES_ENCRYPTION_KEY: secretKey,
    FILES_DIR: z.string().min(1).default('./data/files'),
    SMS_PROVIDER: z.enum(['none', 'console', 'twilio']).default('none'),
    TWILIO_ACCOUNT_SID: z.string().startsWith('AC').optional(),
    TWILIO_KEY_SID: z.string().startsWith('SK').optional(),
    TWILIO_KEY_SECRET: z.string().min(1).optional(),
    TWILIO_SENDER: z.string().min(3).optional(),
    /** Comma separated, as +2010.... When set, no other number gets a message. */
    SMS_TEST_NUMBERS: z
      .string()
      .regex(/^\+201\d{9}(,\+201\d{9})*$/)
      .transform((numbers) => numbers.split(','))
      .optional(),
    EMAIL_PROVIDER: z.enum(['none', 'console', 'smtp']).default('none'),
    SMTP_HOST: z.string().min(3).optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(465),
    /** The mailbox that emails come from. */
    SMTP_USER: z.email().optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
  })
  .refine(
    (env) =>
      env.EMAIL_PROVIDER !== 'smtp' ||
      Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD),
    {
      path: ['EMAIL_PROVIDER'],
      message: 'SMTP needs its host, user and password',
    },
  )
  .refine(
    (env) =>
      env.SMS_PROVIDER !== 'twilio' ||
      Boolean(
        env.TWILIO_ACCOUNT_SID &&
        env.TWILIO_KEY_SID &&
        env.TWILIO_KEY_SECRET &&
        env.TWILIO_SENDER,
      ),
    {
      path: ['SMS_PROVIDER'],
      message: 'Twilio needs its account, key, secret and sender',
    },
  )
  .refine(
    (env) =>
      env.NODE_ENV !== 'production' ||
      (env.SMS_PROVIDER !== 'console' && env.EMAIL_PROVIDER !== 'console'),
    {
      path: ['SMS_PROVIDER'],
      message: 'The console sender would write sign-in codes to the logs',
    },
  );

export type Env = z.infer<typeof envSchema>;
