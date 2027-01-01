import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection, Types } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { User } from '../auth/user.schema.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { MedicineOrder } from '../medicine-orders/medicine-order.schema.js';
import { QuoteRequest } from '../written-quotes/quote-request.schema.js';
import type { SearchText } from './staff-search.schemas.js';

const maxOfEachKind = 10;

export interface SearchResult {
  kind: 'request' | 'order' | 'quote' | 'appointment';
  reference: string;
  sentAt: string;
}

/** Finds work by its number, or everything one patient sent by mobile. */
@Injectable()
export class StaffSearchService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  async find(
    actorUserId: Types.ObjectId,
    { digits, mobile }: SearchText,
  ): Promise<SearchResult[]> {
    if (digits) {
      return this.matching(
        { reference: { $in: ['YC', 'YM', 'YQ'].map((p) => `${p}-${digits}`) } },
        { code: new RegExp(`^${digits}-`) },
      );
    }
    const patient = await this.connection
      .model<User>(User.name)
      .findOne({ mobile });
    if (!patient) return [];
    await this.audit.record(
      actorUserId,
      'patient_searched',
      patient._id.toString(),
    );
    return this.matching({ userId: patient._id }, { userId: patient._id });
  }

  private async matching(
    about: object,
    appointment: object,
  ): Promise<SearchResult[]> {
    const sources = [
      { kind: 'request', model: LabScanRequest.name },
      { kind: 'order', model: MedicineOrder.name },
      { kind: 'quote', model: QuoteRequest.name },
      { kind: 'appointment', model: Appointment.name },
    ] as const;
    const found = await Promise.all(
      sources.map(async ({ kind, model }) => {
        const rows = await this.connection
          .model<{ reference?: string; code?: string; createdAt: Date }>(model)
          .find(kind === 'appointment' ? appointment : about)
          .sort({ createdAt: -1 })
          .limit(maxOfEachKind)
          .select('reference code createdAt')
          .lean();
        return rows.map(({ reference, code, createdAt }) => ({
          kind,
          reference: reference ?? code ?? '',
          sentAt: createdAt.toISOString(),
        }));
      }),
    );
    return found.flat().sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  }
}
