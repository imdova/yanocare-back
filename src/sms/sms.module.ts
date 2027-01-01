import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { ConsoleSmsSender } from './console-sms-sender.js';
import { SmsSender } from './sms-sender.js';
import { UnavailableSmsSender } from './unavailable-sms-sender.js';
import { TestNumbersSmsSender } from './test-numbers-sms-sender.js';
import { TwilioSmsSender } from './twilio-sms-sender.js';

function createSender(config: ConfigService<Env, true>): SmsSender {
  const supplier = createSupplier(config);
  const testNumbers = config.get('SMS_TEST_NUMBERS', { infer: true });
  return testNumbers
    ? new TestNumbersSmsSender(supplier, testNumbers)
    : supplier;
}

function createSupplier(config: ConfigService<Env, true>): SmsSender {
  const get = <K extends keyof Env>(name: K) =>
    config.get(name, { infer: true });
  switch (get('SMS_PROVIDER')) {
    case 'console':
      return new ConsoleSmsSender();
    case 'twilio':
      // The environment check refuses to start without these.
      return new TwilioSmsSender({
        accountSid: get('TWILIO_ACCOUNT_SID')!,
        keySid: get('TWILIO_KEY_SID')!,
        keySecret: get('TWILIO_KEY_SECRET')!,
        sender: get('TWILIO_SENDER')!,
      });
    default:
      return new UnavailableSmsSender();
  }
}

@Module({
  providers: [
    {
      provide: SmsSender,
      inject: [ConfigService],
      useFactory: createSender,
    },
  ],
  exports: [SmsSender],
})
export class SmsModule {}
