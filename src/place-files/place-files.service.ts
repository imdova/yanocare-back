import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection, Model, Types } from 'mongoose';
import { Area } from '../areas/area.schema.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuditAction } from '../audit/audit-log.schema.js';
import { User } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import { Practice } from '../doctors/practice.schema.js';
import { Contract } from '../finance/contract.schema.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { BranchPrice } from '../prices/branch-price.schema.js';
import {
  Branch,
  type BranchDocument,
  type OpeningHours,
} from '../providers/branch.schema.js';
import {
  type PaperKind,
  type ProviderDocument,
  type ProviderType,
} from '../providers/provider.schema.js';
import { ProvidersService } from '../providers/providers.service.js';
import { placeSteps, type PlaceStep } from './place-steps.js';

interface Named {
  slug: string;
  name: LocalizedText;
}

export interface PlaceRow {
  id: string;
  type: ProviderType;
  name: LocalizedText;
  areas: Named[];
  branchCount: number;
  openCount: number;
  /** Branches that never opened and wait for a licence check. */
  reviewCount: number;
  steps: PlaceStep[];
  licenceEndsOn: string | null;
  /** In hundredths of a percent, so 10% is 1000. */
  rate: number | null;
  contact: {
    name: string;
    job: string;
    mobile: string;
    email: string | null;
  } | null;
}

export interface PlaceBranch {
  id: string;
  name: LocalizedText;
  area: Named | null;
  address: LocalizedText;
  phone: string;
  latitude: number;
  longitude: number;
  state: 'open' | 'closed' | 'review';
  hours: OpeningHours | null;
  /** Whole piastres. */
  homeCollectionFee: number | null;
  insurers: string[];
  /** Labs and scan centres only. */
  prices: { count: number; checkedAt: Date } | null;
  /** Clinics only. */
  doctorCount: number;
}

export interface PlaceFile extends PlaceRow {
  legalName: string | null;
  licenceNumber: string;
  taxNumber: string | null;
  commercialRegister: string | null;
  contractFrom: string | null;
  contractTo: string | null;
  papers: { kind: PaperKind; name: string; size: number; addedAt: Date }[];
  /** The commission today first. */
  rates: { rate: number; from: Date; to: Date | null }[];
  branches: PlaceBranch[];
  people: {
    name: string | null;
    email: string;
    mobile: string | null;
    branchIds: string[];
    /** Has not set a password yet. */
    waiting: boolean;
    /** Keeps the prices, hours and people, and not only the requests. */
    manages: boolean;
  }[];
  changes: { action: AuditAction; at: Date; by: string | null }[];
}

interface PriceSummary {
  count: number;
  checkedAt: Date;
}

/** What is known about places, gathered from the areas that keep it. */
interface Facts {
  branches: BranchDocument[];
  areas: Map<string, Named>;
  prices: Map<string, PriceSummary>;
  /** Active doctors with working hours, by branch. */
  doctors: Map<string, number>;
  rates: Map<string, number>;
}

const shownChanges = 10;

@Injectable()
export class PlaceFilesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly providers: ProvidersService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<PlaceRow[]> {
    const providers = await this.providers.list();
    const facts = await this.facts(providers.map(({ _id }) => _id));
    return providers.map((provider) => toRow(provider, facts));
  }

  async get(id: string): Promise<PlaceFile> {
    const provider = await this.providers.require(id);
    const facts = await this.facts([provider._id]);
    const branchIds = facts.branches.map(({ _id }) => _id);
    const [contracts, people, entries] = await Promise.all([
      this.model(Contract)
        .find({ providerId: provider._id })
        .sort({ validFrom: -1 })
        .lean(),
      this.model(User)
        .find({
          roles: 'provider',
          active: true,
          branchIds: { $in: branchIds },
        })
        .select('+passwordHash')
        .sort({ createdAt: 1 }),
      this.audit.list(id, ...branchIds.map(String)),
    ]);
    const latest = entries.slice(0, shownChanges);
    const actors = await this.users.actorsOf(
      latest.map(({ actorUserId }) => actorUserId),
    );
    return {
      ...toRow(provider, facts),
      legalName: provider.legalName ?? null,
      licenceNumber: provider.licenceNumber,
      taxNumber: provider.taxNumber ?? null,
      commercialRegister: provider.commercialRegister ?? null,
      contractFrom: provider.contractFrom ?? null,
      contractTo: provider.contractTo ?? null,
      papers: provider.papers.map(({ kind, name, size, addedAt }) => ({
        kind,
        name,
        size,
        addedAt,
      })),
      rates: contracts.map(({ rate, validFrom, validTo }) => ({
        rate,
        from: validFrom,
        to: validTo,
      })),
      branches: facts.branches.map((branch) => toBranch(branch, facts)),
      people: people.map((person) => ({
        name: person.name ?? null,
        email: person.email!,
        mobile: person.workMobile ?? null,
        branchIds: person.branchIds.map(String),
        waiting: !person.passwordHash,
        manages: person.roles.includes('place_manager'),
      })),
      changes: latest.map(({ action, at, actorUserId }) => ({
        action,
        at,
        by: actors(actorUserId).name,
      })),
    };
  }

  private async facts(providerIds: Types.ObjectId[]): Promise<Facts> {
    const branches = await this.model(Branch)
      .find({ providerId: { $in: providerIds } })
      .sort({ createdAt: 1 });
    const ofBranches = { branchId: { $in: branches.map(({ _id }) => _id) } };
    const [areas, prices, doctors, contracts] = await Promise.all([
      this.model(Area).find().lean(),
      this.model(BranchPrice).aggregate<PriceSummary & { _id: Types.ObjectId }>(
        [
          { $match: { ...ofBranches, validTo: null } },
          {
            $group: {
              _id: '$branchId',
              count: { $sum: 1 },
              checkedAt: { $min: '$checkedAt' },
            },
          },
        ],
      ),
      this.model(Practice).aggregate<{ _id: Types.ObjectId; count: number }>([
        {
          $match: { ...ofBranches, active: true, 'hours.0': { $exists: true } },
        },
        { $group: { _id: '$branchId', count: { $sum: 1 } } },
      ]),
      this.model(Contract)
        .find({ providerId: { $in: providerIds }, validTo: null })
        .lean(),
    ]);
    return {
      branches,
      areas: new Map(
        areas.map(({ _id, slug, nameAr, nameEn }) => [
          _id.toString(),
          { slug, name: { ar: nameAr, en: nameEn } },
        ]),
      ),
      prices: new Map(
        prices.map(({ _id, count, checkedAt }) => [
          _id.toString(),
          { count, checkedAt },
        ]),
      ),
      doctors: new Map(
        doctors.map(({ _id, count }) => [_id.toString(), count]),
      ),
      rates: new Map(
        contracts.map(({ providerId, rate }) => [providerId.toString(), rate]),
      ),
    };
  }

  private model<T>(entity: new () => T): Model<T> {
    return this.connection.model<T>(entity.name);
  }
}

function toRow(provider: ProviderDocument, facts: Facts): PlaceRow {
  const own = facts.branches.filter(({ providerId }) =>
    providerId.equals(provider._id),
  );
  const areas = new Map(
    own.flatMap(({ areaId }) => {
      const area = facts.areas.get(areaId.toString());
      return area ? [[area.slug, area] as const] : [];
    }),
  );
  const rate = facts.rates.get(provider._id.toString()) ?? null;
  const isClinic = provider.type === 'clinic';
  const { contact } = provider;
  return {
    id: provider._id.toString(),
    type: provider.type,
    name: { ar: provider.nameAr, en: provider.nameEn },
    areas: [...areas.values()],
    branchCount: own.length,
    openCount: own.filter(({ verified }) => verified).length,
    reviewCount: own.filter((branch) => stateOf(branch) === 'review').length,
    steps: placeSteps(
      provider,
      own.map((branch) => {
        const id = branch._id.toString();
        const hasDoctors = facts.doctors.has(id);
        return {
          hasHours: isClinic ? hasDoctors : Boolean(branch.hours),
          hasPrices: isClinic ? hasDoctors : facts.prices.has(id),
        };
      }),
      rate,
    ),
    licenceEndsOn: provider.licenceEndsOn ?? null,
    rate,
    contact: contact
      ? {
          name: contact.name,
          job: contact.job,
          mobile: contact.mobile,
          email: contact.email ?? null,
        }
      : null,
  };
}

function stateOf({
  verified,
  closedAt,
}: Pick<Branch, 'verified' | 'closedAt'>): PlaceBranch['state'] {
  if (verified) return 'open';
  return closedAt ? 'closed' : 'review';
}

function toBranch(branch: BranchDocument, facts: Facts): PlaceBranch {
  const id = branch._id.toString();
  return {
    id,
    name: { ar: branch.nameAr, en: branch.nameEn },
    area: facts.areas.get(branch.areaId.toString()) ?? null,
    address: { ar: branch.addressAr, en: branch.addressEn },
    phone: branch.phone,
    latitude: branch.latitude,
    longitude: branch.longitude,
    state: stateOf(branch),
    hours: branch.hours ?? null,
    homeCollectionFee: branch.homeCollectionFee ?? null,
    insurers: branch.insurers,
    prices: facts.prices.get(id) ?? null,
    doctorCount: facts.doctors.get(id) ?? 0,
  };
}
