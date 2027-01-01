import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import type { BookingStatus } from '../bookings/booking-status.js';
import { Booking } from '../bookings/booking.schema.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { addDays, cairoDate, cairoInstant } from '../shared/cairo-date.js';

export interface TodayVisit {
  code: string;
  at: string;
  /** A lab, a scan centre or a doctor. Never the patient. */
  place: LocalizedText;
  kind: 'lab' | 'scan_centre' | 'doctor';
  state: 'confirmed' | 'arrived' | 'completed' | 'no_show';
}

const agreed: BookingStatus[] = ['confirmed', 'completed', 'no_show'];

/** Visits of this calendar day in Cairo that the place has agreed to. */
@Injectable()
export class TodayVisitsService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async list(now = new Date()): Promise<TodayVisit[]> {
    const date = cairoDate(now);
    const today = {
      $gte: cairoInstant(date, '00:00'),
      $lt: cairoInstant(addDays(date, 1), '00:00'),
    };
    const [bookings, appointments] = await Promise.all([
      this.connection
        .model<Booking>(Booking.name)
        .find({ status: { $in: agreed }, 'visit.slotAt': today })
        .lean(),
      this.connection
        .model<Appointment>(Appointment.name)
        .find({ status: { $in: agreed }, slotAt: today })
        .lean(),
    ]);
    return [
      ...bookings.map((booking): TodayVisit => {
        const { visit } = booking;
        return {
          code: booking.code,
          at: visit.slotAt.toISOString(),
          place: {
            ar: `${visit.providerAr} · ${visit.branchAr}`,
            en: `${visit.providerEn} · ${visit.branchEn}`,
          },
          kind: visit.providerType === 'lab' ? 'lab' : 'scan_centre',
          state: stateOf(booking),
        };
      }),
      ...appointments.map((appointment): TodayVisit => ({
        code: appointment.code,
        at: appointment.slotAt.toISOString(),
        place: { ar: appointment.doctorAr, en: appointment.doctorEn },
        kind: 'doctor',
        state: stateOf(appointment),
      })),
    ].sort((a, b) => a.at.localeCompare(b.at));
  }
}

function stateOf({
  status,
  arrivedAt,
}: Pick<Booking, 'status' | 'arrivedAt'>): TodayVisit['state'] {
  if (status === 'completed' || status === 'no_show') return status;
  return arrivedAt ? 'arrived' : 'confirmed';
}
