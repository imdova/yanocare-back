import { Injectable } from '@nestjs/common';
import { UsersService } from '../auth/users.service.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { ProvidersService } from '../providers/providers.service.js';
import { CommissionsService } from './commissions.service.js';
import type { DisputeReason } from './dispute.schema.js';

export interface DisputeResponse {
  id: string;
  code: string;
  place: LocalizedText | null;
  reason: DisputeReason;
  agreedAmount: number;
  /** The commission this visit takes, or null without a contract. */
  rate: number | null;
  openedAt: string;
  resolved: {
    at: string;
    by: string | null;
    note: string;
    /** What the patient paid, or null when it ended with no commission. */
    paidAmount: number | null;
  } | null;
}

/** Visits that the patient and the place describe differently. */
@Injectable()
export class DisputesService {
  constructor(
    private readonly commissions: CommissionsService,
    private readonly providers: ProvidersService,
    private readonly users: UsersService,
  ) {}

  async list(open: boolean): Promise<DisputeResponse[]> {
    const disputes = await this.commissions.listDisputes(open);
    const [branches, lines, actors] = await Promise.all([
      this.providers.listBranches({
        _id: { $in: disputes.map(({ branchId }) => branchId) },
      }),
      this.commissions.linesOf(disputes.map(({ bookingId }) => bookingId)),
      this.users.actorsOf(
        disputes.flatMap(({ resolvedBy }) => resolvedBy ?? []),
      ),
    ]);
    const places = new Map(
      branches.map((place) => [place.branch._id.toString(), place]),
    );
    return Promise.all(
      disputes.map(async (dispute) => {
        const place = places.get(dispute.branchId.toString());
        const line = lines.get(dispute.bookingId.toString());
        const { resolvedAt, resolvedBy, note } = dispute;
        return {
          id: dispute._id.toString(),
          code: dispute.code,
          place: place
            ? {
                ar: `${place.provider.nameAr} · ${place.branch.nameAr}`,
                en: `${place.provider.nameEn} · ${place.branch.nameEn}`,
              }
            : null,
          reason: dispute.reason,
          agreedAmount: dispute.agreedAmount,
          // Where the place says nobody came, there is no line yet.
          rate: line
            ? line.rate
            : place
              ? await this.commissions.rateAt(
                  place.provider._id,
                  dispute.openedAt,
                )
              : null,
          openedAt: dispute.openedAt.toISOString(),
          resolved: resolvedAt
            ? {
                at: resolvedAt.toISOString(),
                by: resolvedBy ? actors(resolvedBy).name : null,
                note: note ?? '',
                paidAmount: line?.status === 'due' ? line.baseAmount : null,
              }
            : null,
        };
      }),
    );
  }
}
