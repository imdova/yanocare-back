import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter, Types } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { isLicenceValid } from '../shared/licence.js';
import { Branch, type BranchDocument } from './branch.schema.js';
import { Provider, type ProviderDocument } from './provider.schema.js';

export interface BranchOfProvider {
  branch: BranchDocument;
  provider: ProviderDocument;
}

export type NewPlace = Pick<
  Provider,
  'type' | 'nameAr' | 'nameEn' | 'licenceNumber'
>;
export type BranchDetails = Pick<
  Branch,
  | 'areaId'
  | 'nameAr'
  | 'nameEn'
  | 'addressAr'
  | 'addressEn'
  | 'phone'
  | 'latitude'
  | 'longitude'
>;

@Injectable()
export class ProvidersService {
  constructor(
    @InjectModel(Branch.name) private readonly branches: Model<Branch>,
    @InjectModel(Provider.name) private readonly providers: Model<Provider>,
  ) {}

  async requireVerifiedBranch(id: string): Promise<BranchOfProvider> {
    const [found] = await this.listBranches({ _id: id, verified: true });
    if (!found) throw new ApiException('branch_not_found');
    return found;
  }

  async listBranches(filter: QueryFilter<Branch>): Promise<BranchOfProvider[]> {
    const branches = await this.branches.find(filter).sort({ createdAt: -1 });
    const providers = await this.providers.find({
      _id: { $in: branches.map((branch) => branch.providerId) },
    });
    const byId = new Map(providers.map((p) => [p._id.toString(), p]));
    return branches.flatMap((branch) => {
      const provider = byId.get(branch.providerId.toString());
      return provider ? [{ branch, provider }] : [];
    });
  }

  async require(id: string): Promise<ProviderDocument> {
    const provider = await this.providers.findById(id);
    if (!provider) throw new ApiException('place_not_found');
    return provider;
  }

  list(): Promise<ProviderDocument[]> {
    return this.providers.find().sort({ createdAt: -1 }).exec();
  }

  /** It has no branch yet, and cannot be offered until one is verified. */
  async add(provider: NewPlace): Promise<Types.ObjectId> {
    return (await this.providers.create(provider))._id;
  }

  async addBranch(
    providerId: string,
    branch: BranchDetails,
  ): Promise<Types.ObjectId> {
    const provider = await this.require(providerId);
    const added = { ...branch, providerId: provider._id };
    return (await this.branches.create(added))._id;
  }

  async changeBranch(id: string, details: BranchDetails): Promise<void> {
    const branch = await this.branches.findByIdAndUpdate(id, details, {
      runValidators: true,
    });
    if (!branch) throw new ApiException('branch_not_found');
  }

  async setVisitDetails(
    id: string,
    {
      hours,
      homeCollectionFee,
      insurers,
    }: Pick<Branch, 'hours' | 'homeCollectionFee' | 'insurers'>,
  ): Promise<void> {
    const branch = await this.branches.findById(id);
    if (!branch) throw new ApiException('branch_not_found');
    branch.set({ hours, homeCollectionFee, insurers });
    await branch.save();
  }

  /** The licence is checked by a person. This only refuses what is missing. */
  async setVerified(id: string, verified: boolean): Promise<void> {
    const branch = await this.branches.findById(id);
    if (!branch) throw new ApiException('branch_not_found');
    if (verified) {
      const provider = await this.require(branch.providerId.toString());
      if (!hasValidLicence(provider)) {
        throw new ApiException('licence_incomplete');
      }
    }
    branch.set({ verified, closedAt: verified ? undefined : new Date() });
    await branch.save();
  }
}

export function hasValidLicence(
  { licenceNumber, licenceEndsOn, papers }: Provider,
  today?: string,
): boolean {
  return isLicenceValid(
    {
      number: licenceNumber,
      endsOn: licenceEndsOn,
      hasPaper: papers.some(({ kind }) => kind === 'licence'),
    },
    today,
  );
}
