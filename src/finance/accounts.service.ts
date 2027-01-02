import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model, type QueryFilter } from 'mongoose';
import { UsersService, type Actor } from '../auth/users.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type {
  ProviderDocument,
  ProviderType,
} from '../providers/provider.schema.js';
import { ProvidersService } from '../providers/providers.service.js';
import { cairoInstant } from '../shared/cairo-date.js';
import {
  AccountEntry,
  type AccountEntryDocument,
  type EntryKind,
  type PaymentMethod,
} from './account-entry.schema.js';
import { accountSums, type AccountSums } from './account-sums.js';
import {
  CommissionLine,
  type CommissionLineDocument,
  type CommissionStatus,
} from './commission-line.schema.js';
import { Contract } from './contract.schema.js';
import type { AddEntry } from './finance.schemas.js';

export interface AccountRow extends AccountSums {
  id: string;
  name: LocalizedText;
  type: ProviderType;
  /** Today's rate in hundredths of a percent, or null without a contract. */
  rate: number | null;
}

export interface AccountFile extends AccountRow {
  month: string;
  /** Completed visits of the month. Nothing here says who came. */
  lines: {
    code: string;
    completedAt: string;
    baseAmount: number;
    rate: number | null;
    amount: number | null;
    status: CommissionStatus;
  }[];
  /** Payments and adjustments of the month, the voided ones too. */
  entries: {
    id: string;
    kind: EntryKind;
    amount: number;
    day: string;
    method: PaymentMethod | null;
    reference: string | null;
    note: string | null;
    by: string | null;
    voided: { reason: string; by: string | null; at: string } | null;
  }[];
  /** The latest first. */
  rates: { rate: number; from: string; to: string | null; by: string | null }[];
}

/** What each place owes: its commission, less what it paid. */
@Injectable()
export class AccountsService {
  constructor(
    @InjectModel(CommissionLine.name)
    private readonly lines: Model<CommissionLine>,
    @InjectModel(AccountEntry.name)
    private readonly entries: Model<AccountEntry>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    private readonly providers: ProvidersService,
    private readonly users: UsersService,
  ) {}

  /** Every place, also those with no visits, so a missing contract shows. */
  async list(month: string): Promise<AccountRow[]> {
    const providers = await this.providers.list();
    return (await this.load(providers, month)).map(({ row }) => row);
  }

  async get(id: string, month: string): Promise<AccountFile> {
    const provider = await this.providers.require(id);
    const [[{ row, lines, entries }], rates] = await Promise.all([
      this.load([provider], month),
      this.contracts.find({ providerId: provider._id }).sort({ validFrom: -1 }),
    ]);
    const actors = await this.users.actorsOf([
      ...entries.flatMap(({ actorUserId, voidedBy }) =>
        voidedBy ? [actorUserId, voidedBy] : [actorUserId],
      ),
      ...rates.map(({ savedBy }) => savedBy),
    ]);
    return {
      ...row,
      month,
      lines: lines.map((line) => ({
        code: line.code,
        completedAt: line.completedAt.toISOString(),
        baseAmount: line.baseAmount,
        rate: line.rate,
        amount: line.amount,
        status: line.status,
      })),
      entries: entries.map((entry) => toEntry(entry, actors)),
      rates: rates.map(({ rate, validFrom, validTo, savedBy }) => ({
        rate,
        from: validFrom.toISOString(),
        to: validTo?.toISOString() ?? null,
        by: actors(savedBy).name,
      })),
    };
  }

  async addEntry(
    actorUserId: Types.ObjectId,
    id: string,
    input: AddEntry,
  ): Promise<void> {
    const { _id: providerId } = await this.providers.require(id);
    await this.entries.updateOne(
      { submissionId: input.submissionId },
      { $setOnInsert: { ...input, providerId, actorUserId, voidedAt: null } },
      { upsert: true, runValidators: true },
    );
  }

  /** It stays on the account, crossed out, and counts no more. */
  async voidEntry(
    actorUserId: Types.ObjectId,
    id: string,
    voidReason: string,
  ): Promise<void> {
    const voided = await this.entries.findOneAndUpdate(
      { _id: id, voidedAt: null },
      { voidedAt: new Date(), voidedBy: actorUserId, voidReason },
    );
    if (voided) return;
    const exists = await this.entries.exists({ _id: id });
    throw new ApiException(exists ? 'request_changed' : 'not_found');
  }

  private async load(
    providers: ProviderDocument[],
    month: string,
  ): Promise<
    {
      row: AccountRow;
      lines: CommissionLineDocument[];
      entries: AccountEntryDocument[];
    }[]
  > {
    const providerId = { $in: providers.map(({ _id }) => _id) };
    const first = `${month}-01`;
    const next = `${nextMonth(month)}-01`;
    const from = cairoInstant(first, '00:00');
    const to = cairoInstant(next, '00:00');
    const [lines, entries, contracts, earlier] = await Promise.all([
      this.lines
        .find({ providerId, completedAt: { $gte: from, $lt: to } })
        .sort({ completedAt: 1 }),
      this.entries
        .find({ providerId, day: { $gte: first, $lt: next } })
        .sort({ day: 1, createdAt: 1 }),
      this.contracts.find({ providerId, validTo: null }),
      this.openings(
        { providerId, completedAt: { $lt: from }, status: 'due' },
        { providerId, day: { $lt: first }, voidedAt: null },
      ),
    ]);
    const rates = new Map(
      contracts.map((contract) => [String(contract.providerId), contract.rate]),
    );
    return providers.map((provider) => {
      const id = provider._id.toString();
      const isOwn = (row: { providerId: Types.ObjectId }) =>
        row.providerId.toString() === id;
      const ownLines = lines.filter(isOwn);
      const ownEntries = entries.filter(isOwn);
      return {
        row: {
          id,
          name: { ar: provider.nameAr, en: provider.nameEn },
          type: provider.type,
          rate: rates.get(id) ?? null,
          ...accountSums(earlier.get(id) ?? 0, ownLines, ownEntries),
        },
        lines: ownLines,
        entries: ownEntries,
      };
    });
  }

  /** What was left of each place's account before the month. */
  private async openings(
    lines: QueryFilter<CommissionLine>,
    entries: QueryFilter<AccountEntry>,
  ): Promise<Map<string, number>> {
    type Sum = { _id: Types.ObjectId; total: number };
    const [owed, entered] = await Promise.all([
      this.lines.aggregate<Sum>([
        { $match: lines },
        { $group: { _id: '$providerId', total: { $sum: '$amount' } } },
      ]),
      this.entries.aggregate<Sum>([
        { $match: entries },
        {
          $group: {
            _id: '$providerId',
            total: {
              $sum: {
                $cond: [
                  { $eq: ['$kind', 'charge'] },
                  '$amount',
                  { $multiply: ['$amount', -1] },
                ],
              },
            },
          },
        },
      ]),
    ]);
    const openings = new Map<string, number>();
    for (const { _id, total } of [...owed, ...entered]) {
      const id = _id.toString();
      openings.set(id, (openings.get(id) ?? 0) + total);
    }
    return openings;
  }
}

function toEntry(
  entry: AccountEntryDocument,
  actors: (id: Types.ObjectId) => Actor,
): AccountFile['entries'][number] {
  const { voidedAt, voidedBy, voidReason } = entry;
  return {
    id: entry._id.toString(),
    kind: entry.kind,
    amount: entry.amount,
    day: entry.day,
    method: entry.method ?? null,
    reference: entry.reference ?? null,
    note: entry.note ?? null,
    by: actors(entry.actorUserId).name,
    voided: voidedAt
      ? {
          reason: voidReason ?? '',
          by: voidedBy ? actors(voidedBy).name : null,
          at: voidedAt.toISOString(),
        }
      : null,
  };
}

function nextMonth(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
}
