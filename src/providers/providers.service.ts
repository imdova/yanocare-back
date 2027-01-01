import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { Branch, type BranchDocument } from './branch.schema.js';
import { Provider, type ProviderDocument } from './provider.schema.js';

export interface VerifiedBranch {
  branch: BranchDocument;
  provider: ProviderDocument;
}

@Injectable()
export class ProvidersService {
  constructor(
    @InjectModel(Branch.name) private readonly branches: Model<Branch>,
    @InjectModel(Provider.name) private readonly providers: Model<Provider>,
  ) {}

  async requireVerifiedBranch(id: string): Promise<VerifiedBranch> {
    const branch = await this.branches.findOne({ _id: id, verified: true });
    const provider =
      branch && (await this.providers.findById(branch.providerId));
    if (!provider) throw new ApiException('branch_not_found');
    return { branch, provider };
  }
}
