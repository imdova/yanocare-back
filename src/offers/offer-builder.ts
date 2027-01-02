import { Injectable } from '@nestjs/common';
import { ApiException } from '../infrastructure/http/api-error.js';
import { itemKey } from '../lab-scan-requests/item-key.js';
import type {
  LabScanRequestDocument,
  RequestedItem,
} from '../lab-scan-requests/lab-scan-request.schema.js';
import { itemKindOf } from '../providers/provider.schema.js';
import { ProvidersService } from '../providers/providers.service.js';
import type { Visit } from '../visits/visit.schema.js';
import type { Offer } from './quote.schema.js';
import type { OfferInput } from './offers.schemas.js';

type VisitInput = OfferInput['visits'][number];

/** Turns what operations typed into an offer a patient can trust. */
@Injectable()
export class OfferBuilder {
  constructor(private readonly providers: ProvidersService) {}

  /** Every wanted item must appear once: with a price, or as not available. */
  async build(
    input: OfferInput,
    request: LabScanRequestDocument,
    wanted: RequestedItem[],
  ): Promise<Omit<Offer, '_id'>> {
    if (wanted.some(({ contrast }) => contrast === 'unsure')) {
      throw new ApiException('contrast_unknown');
    }
    const given = input.visits.flatMap((v) => v.lines.map(itemKey)).sort();
    const expected = wanted.map(itemKey).sort();
    if (given.join() !== expected.join()) {
      throw new ApiException('offer_items_mismatch');
    }
    if (!input.visits.every((v) => v.lines.some((l) => l.price !== null))) {
      throw new ApiException('offer_items_mismatch');
    }
    return {
      distanceKm: input.distanceKm,
      visits: await Promise.all(
        input.visits.map((visit) => this.buildVisit(visit, request, wanted)),
      ),
    };
  }

  private async buildVisit(
    input: VisitInput,
    request: LabScanRequestDocument,
    wanted: RequestedItem[],
  ): Promise<Visit> {
    const { branch, provider } = await this.providers.requireVerifiedBranch(
      input.branchId,
    );
    const items = new Map(wanted.map((item) => [itemKey(item), item]));
    const lines = input.lines.map((line) => {
      const item = items.get(itemKey(line))!;
      if (item.kind !== itemKindOf[provider.type]) {
        throw new ApiException('offer_items_mismatch');
      }
      return {
        slug: item.slug,
        nameAr: item.nameAr,
        nameEn: item.nameEn,
        side: item.side,
        contrast: item.contrast,
        price: line.price ?? undefined,
      };
    });
    const atHome = input.homeCollectionFee !== undefined;
    if (atHome && !(request.homeCollection && provider.type === 'lab')) {
      throw new ApiException('offer_items_mismatch');
    }
    const slotAt = new Date(input.slotAt);
    if (slotAt.getTime() <= Date.now()) throw new ApiException('slot_invalid');

    return {
      branchId: branch._id,
      providerType: provider.type,
      providerAr: provider.nameAr,
      providerEn: provider.nameEn,
      branchAr: branch.nameAr,
      branchEn: branch.nameEn,
      addressAr: branch.addressAr,
      addressEn: branch.addressEn,
      latitude: branch.latitude,
      longitude: branch.longitude,
      phone: branch.phone,
      slotAt,
      lines,
      homeCollectionFee: input.homeCollectionFee,
      exclusionsAr: input.exclusions?.ar,
      exclusionsEn: input.exclusions?.en,
      preparationAr: input.preparation?.ar,
      preparationEn: input.preparation?.en,
    };
  }
}
