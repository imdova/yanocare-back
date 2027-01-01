import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { ProviderType } from './provider.schema.js';
import type { BranchOfProvider } from './providers.service.js';

export interface BranchResponse {
  id: string;
  providerId: string;
  type: ProviderType;
  provider: LocalizedText;
  branch: LocalizedText;
  address: LocalizedText;
  phone: string;
  licenceNumber: string;
  verified: boolean;
}

export function toBranchResponse({
  branch,
  provider,
}: BranchOfProvider): BranchResponse {
  return {
    id: branch._id.toString(),
    providerId: provider._id.toString(),
    type: provider.type,
    provider: { ar: provider.nameAr, en: provider.nameEn },
    branch: { ar: branch.nameAr, en: branch.nameEn },
    address: { ar: branch.addressAr, en: branch.addressEn },
    phone: branch.phone,
    licenceNumber: provider.licenceNumber,
    verified: branch.verified,
  };
}
