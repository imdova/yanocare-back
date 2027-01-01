import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Connection, Model } from 'mongoose';
import request from 'supertest';
import { configureApp } from '../src/app.setup.js';
import { EmailSender, type Email } from '../src/email/email-sender.js';
import { SmsSender } from '../src/sms/sms-sender.js';

const baseUri =
  process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/?replicaSet=rs0';

/** Keeps the last message per number instead of sending it. */
export class TestSms extends SmsSender {
  readonly last = new Map<string, string>();

  send(mobile: string, text: string): Promise<void> {
    this.last.set(mobile, text);
    return Promise.resolve();
  }

  codeFor(mobile: string): string {
    return /\d{6}/.exec(this.last.get(mobile) ?? '')?.[0] ?? '';
  }
}

/** Off at first, as on a server without a mailbox. */
export class TestEmails extends EmailSender {
  isOn = false;
  readonly sent: Email[] = [];

  send(email: Email): Promise<void> {
    this.sent.push(email);
    return Promise.resolve();
  }

  /** The code or the secret of the link in the last email. */
  lastSecret(): string {
    const { action } = this.sent.at(-1)!;
    return 'code' in action ? action.code : action.url.split('#')[1];
  }
}

export interface TestApp {
  emails: TestEmails;
  app: NestExpressApplication;
  sms: TestSms;
  filesDir: string;
  http: () => ReturnType<typeof request>;
  model: <T>(entity: new () => T) => Model<T>;
  seed: () => Promise<void>;
  close: () => Promise<void>;
}

/** The real application on its own database, with reference data in place. */
export async function startTestApp(name: string): Promise<TestApp> {
  const filesDir = await mkdtemp(join(tmpdir(), 'yanocare-'));
  const uri = new URL(baseUri);
  uri.pathname = `/yanocare_${name}_${process.pid}`;
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: uri.toString(),
    AUTH_SECRET: randomBytes(32).toString('base64'),
    FILES_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    FILES_DIR: filesDir,
  });
  // Imported after the environment is set, because modules read it on import.
  const { SeedModule } = await import('../src/seed/seed.module.js');
  const { SeedService } = await import('../src/seed/seed.service.js');

  const sms = new TestSms();
  const emails = new TestEmails();
  const moduleRef = await Test.createTestingModule({ imports: [SeedModule] })
    .overrideProvider(ThrottlerGuard)
    .useValue({ canActivate: () => true })
    .overrideProvider(SmsSender)
    .useValue(sms)
    .overrideProvider(EmailSender)
    .useValue(emails)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  const seed = () => app.get(SeedService).run();
  await seed();

  return {
    app,
    sms,
    emails,
    filesDir,
    seed,
    http: () => request(app.getHttpServer()),
    model: (entity) => app.get(getModelToken(entity.name), { strict: false }),
    close: async () => {
      await app
        .get<Connection>(getConnectionToken(), { strict: false })
        .dropDatabase();
      await app.close();
      await rm(filesDir, { recursive: true });
    },
  };
}
