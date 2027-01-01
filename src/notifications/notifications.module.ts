import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SmsModule } from '../sms/sms.module.js';
import { PatientNotifier } from './patient-notifier.js';
import { PlaceNotifier } from './place-notifier.js';

@Module({
  imports: [AuthModule, SmsModule],
  providers: [PatientNotifier, PlaceNotifier],
  exports: [PatientNotifier, PlaceNotifier],
})
export class NotificationsModule {}
