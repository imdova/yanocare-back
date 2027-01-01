import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SmsModule } from '../sms/sms.module.js';
import { PatientNotifier } from './patient-notifier.js';

@Module({
  imports: [AuthModule, SmsModule],
  providers: [PatientNotifier],
  exports: [PatientNotifier],
})
export class NotificationsModule {}
