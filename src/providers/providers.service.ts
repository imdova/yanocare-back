import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { Connection, Model, QueryFilter, Types } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { Branch, type BranchDocument } from './branch.schema.js';
import { Provider, type ProviderDocument } from './provider.schema.js';

export interface BranchOfProvider {
  branch: BranchDocument;
  provider: ProviderDocument;
}

@Injectable()
export class ProvidersService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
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

  /** A new place, with its first branch. It cannot be offered until verified. */
  async add(
    provider: Provider,
    branch: Omit<Branch, 'providerId' | 'verified'>,
  ): Promise<void> {
    await this.connection.transaction(async (session) => {
      const [saved] = await this.providers.create([provider], { session });
      await this.branches.create([{ ...branch, providerId: saved._id }], {
        session,
      });
    });
  }

  /** Another branch of a place that is already here. */
  async addBranch(
    providerId: string,
    branch: Omit<Branch, 'providerId' | 'verified'>,
  ): Promise<void> {
    const provider = await this.providers.findById(providerId);
    if (!provider) throw new ApiException('branch_not_found');
    await this.branches.create({ ...branch, providerId: provider._id });
  }

  async setVisitDetails(
    id: string,
    { hours, homeCollectionFee }: Pick<Branch, 'hours' | 'homeCollectionFee'>,
  ): Promise<void> {
    const branch = await this.branches.findById(id);
    if (!branch) throw new ApiException('branch_not_found');
    branch.set({ hours, homeCollectionFee });
    await branch.save();
  }

  async setVerified(id: string, verified: boolean): Promise<Types.ObjectId> {
    const branch = await this.branches.findByIdAndUpdate(id, { verified });
    if (!branch) throw new ApiException('branch_not_found');
    return branch._id;
  }
}
