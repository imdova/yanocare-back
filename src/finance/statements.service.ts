import { Injectable } from '@nestjs/common';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { ProvidersService } from '../providers/providers.service.js';
import { cairoInstant } from '../shared/cairo-date.js';
import type { CommissionStatus } from './commission-line.schema.js';
import { CommissionsService } from './commissions.service.js';
import type { DisputeReason } from './dispute.schema.js';

export interface Statement {
  providerId: string;
  provider: LocalizedText;
  /** Today's rate in hundredths of a percent, or null without a contract. */
  rate: number | null;
  /** Whole piastres. */
  due: number;
  paused: number;
  lines: {
    code: string;
    completedAt: Date;
    baseAmount: number;
    rate: number | null;
    amount: number | null;
    status: CommissionStatus;
  }[];
}

export interface DisputeResponse {
  id: string;
  code: string;
  place: LocalizedText | null;
  reason: DisputeReason;
  agreedAmount: number;
  openedAt: Date;
  resolvedAt: Date | null;
  note: string | null;
}

@Injectable()
export class StatementsService {
  constructor(
    private readonly commissions: CommissionsService,
    private readonly providers: ProvidersService,
  ) {}

  /** Every place, also those with no visits, so a missing contract shows. */
  async forMonth(month: string): Promise<Statement[]> {
    const [lines, rates, branches] = await Promise.all([
      this.commissions.listLines(
        cairoInstant(`${month}-01`, '00:00'),
        cairoInstant(`${nextMonth(month)}-01`, '00:00'),
      ),
      this.commissions.ratesToday(),
      this.providers.listBranches({}),
    ]);
    const providers = new Map(
      branches.map(({ provider }) => [provider._id.toString(), provider]),
    );
    return [...providers].map(([providerId, provider]) => {
      const own = lines.filter((l) => l.providerId.toString() === providerId);
      const sum = (status: CommissionStatus) =>
        own
          .filter((line) => line.status === status)
          .reduce((total, line) => total + (line.amount ?? 0), 0);
      return {
        providerId,
        provider: { ar: provider.nameAr, en: provider.nameEn },
        rate: rates.get(providerId) ?? null,
        due: sum('due'),
        paused: sum('paused'),
        lines: own.map((line) => ({
          code: line.code,
          completedAt: line.completedAt,
          baseAmount: line.baseAmount,
          rate: line.rate,
          amount: line.amount,
          status: line.status,
        })),
      };
    });
  }

  async disputes(open: boolean): Promise<DisputeResponse[]> {
    const disputes = await this.commissions.listDisputes(open);
    const branches = await this.providers.listBranches({
      _id: { $in: disputes.map(({ branchId }) => branchId) },
    });
    const names = new Map(
      branches.map(({ branch, provider }) => [
        branch._id.toString(),
        {
          ar: `${provider.nameAr} · ${branch.nameAr}`,
          en: `${provider.nameEn} · ${branch.nameEn}`,
        },
      ]),
    );
    return disputes.map((dispute) => ({
      id: dispute._id.toString(),
      code: dispute.code,
      place: names.get(dispute.branchId.toString()) ?? null,
      reason: dispute.reason,
      agreedAmount: dispute.agreedAmount,
      openedAt: dispute.openedAt,
      resolvedAt: dispute.resolvedAt,
      note: dispute.note ?? null,
    }));
  }
}

function nextMonth(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
}
