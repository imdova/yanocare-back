import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { ConsoleSmsSender } from './console-sms-sender.js';
import { SmsSender } from './sms-sender.js';
import { UnavailableSmsSender } from './unavailable-sms-sender.js';

@Module({
  providers: [
    {
      provide: SmsSender,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        config.get('SMS_PROVIDER', { infer: true }) === 'console'
          ? new ConsoleSmsSender()
          : new UnavailableSmsSender(),
    },
  ],
  exports: [SmsSender],
})
export class SmsModule {}
