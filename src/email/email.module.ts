import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { ConsoleEmailSender } from './console-email-sender.js';
import { EmailSender } from './email-sender.js';
import { SmtpEmailSender } from './smtp-email-sender.js';
import { UnavailableEmailSender } from './unavailable-email-sender.js';

function createSender(config: ConfigService<Env, true>): EmailSender {
  const get = <K extends keyof Env>(name: K) =>
    config.get(name, { infer: true });
  switch (get('EMAIL_PROVIDER')) {
    case 'console':
      return new ConsoleEmailSender();
    case 'smtp':
      // The environment check refuses to start without these.
      return new SmtpEmailSender({
        host: get('SMTP_HOST')!,
        port: get('SMTP_PORT'),
        user: get('SMTP_USER')!,
        password: get('SMTP_PASSWORD')!,
        siteUrl: get('SITE_URL'),
      });
    default:
      return new UnavailableEmailSender();
  }
}

@Module({
  providers: [
    {
      provide: EmailSender,
      inject: [ConfigService],
      useFactory: createSender,
    },
  ],
  exports: [EmailSender],
})
export class EmailModule {}
