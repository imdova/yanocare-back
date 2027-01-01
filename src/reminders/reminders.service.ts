import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron } from '@nestjs/schedule';
import type { Model } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import { Booking } from '../bookings/booking.schema.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { PatientNotifier } from '../notifications/patient-notifier.js';
import { addDays, cairoDate, cairoInstant } from '../shared/cairo-date.js';

/** Writes to each patient once, the evening before a confirmed visit. */
@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(LabScanRequest.name)
    private readonly requests: Model<LabScanRequest>,
    @InjectModel(Appointment.name)
    private readonly appointments: Model<Appointment>,
    private readonly notifier: PatientNotifier,
  ) {}

  /** Runs more than once, so a restart at six o'clock skips nobody. */
  @Cron('0 */15 18-20 * * *', {
    timeZone: 'Africa/Cairo',
    waitForCompletion: true,
  })
  async remindTomorrow(): Promise<void> {
    try {
      const tomorrow = addDays(cairoDate(new Date()), 1);
      const from = cairoInstant(tomorrow, '00:00');
      const to = cairoInstant(addDays(tomorrow, 1), '00:00');
      await this.remindLabVisits(from, to);
      await this.remindAppointments(from, to);
    } catch (error) {
      this.logger.error('Reminders stopped', (error as Error).stack);
    }
  }

  private async remindLabVisits(from: Date, to: Date): Promise<void> {
    for (;;) {
      // Marked first, so a message is never sent twice.
      const booking = await this.bookings.findOneAndUpdate(
        {
          status: 'confirmed',
          'visit.slotAt': { $gte: from, $lt: to },
          remindedAt: null,
        },
        { remindedAt: new Date() },
      );
      if (!booking) return;
      const request = await this.requests.findById(booking.requestId);
      if (request) await this.notifier.notify(request, 'reminder');
    }
  }

  private async remindAppointments(from: Date, to: Date): Promise<void> {
    for (;;) {
      const appointment = await this.appointments.findOneAndUpdate(
        {
          status: 'confirmed',
          slotAt: { $gte: from, $lt: to },
          remindedAt: null,
        },
        { remindedAt: new Date() },
      );
      if (!appointment) return;
      const { userId, locale, code } = appointment;
      await this.notifier.tell(
        { userId, locale, path: `/account/appointments/${code}` },
        'reminder',
      );
    }
  }
}
