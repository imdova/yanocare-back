import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import { DoctorQuestion } from '../doctor-questions/doctor-question.schema.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { MedicineOrder } from '../medicine-orders/medicine-order.schema.js';
import { QuoteRequest } from '../written-quotes/quote-request.schema.js';
import type { Span } from './period.js';

/** What each service keeps, and the ways it ends. The rest is still open. */
const services = {
  labs: {
    model: LabScanRequest.name,
    done: { status: 'completed' },
    stopped: { status: { $in: ['no_show', 'expired', 'cancelled'] } },
  },
  doctors: {
    model: Appointment.name,
    done: { status: 'completed' },
    stopped: { status: { $in: ['no_show', 'declined', 'cancelled'] } },
  },
  medicines: {
    model: MedicineOrder.name,
    done: { status: 'delivered' },
    stopped: { status: 'cancelled' },
  },
  quotes: {
    model: QuoteRequest.name,
    done: { status: 'closed', 'events.result': 'arranged' },
    stopped: {
      status: { $in: ['closed', 'cancelled'] },
      'events.result': { $ne: 'arranged' },
    },
  },
  questions: {
    model: DoctorQuestion.name,
    done: { answerId: { $exists: true } },
    stopped: {
      answerId: { $exists: false },
      closeReason: { $exists: true },
    },
  },
};
export type ReportedService = keyof typeof services;

export interface ServiceNumbers {
  service: ReportedService;
  received: number;
  done: number;
  stopped: number;
  open: number;
}

@Injectable()
export class ServiceNumbersService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  /** What patients sent in this time, and how far it is today. */
  list({ from, until }: Span): Promise<ServiceNumbers[]> {
    const sent = { createdAt: { $gte: from, $lt: until } };
    return Promise.all(
      (Object.keys(services) as ReportedService[]).map(async (service) => {
        const { model, done, stopped } = services[service];
        const count = (ending: object) =>
          this.connection.model(model).countDocuments({ ...sent, ...ending });
        const [received, finished, ended] = await Promise.all([
          count({}),
          count(done),
          count(stopped),
        ]);
        return {
          service,
          received,
          done: finished,
          stopped: ended,
          open: received - finished - ended,
        };
      }),
    );
  }
}
