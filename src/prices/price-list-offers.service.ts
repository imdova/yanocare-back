import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AreasService } from '../areas/areas.service.js';
import { BookingsRepository } from '../bookings/bookings.repository.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type {
  LabScanRequestDocument,
  RequestedItem,
} from '../lab-scan-requests/lab-scan-request.schema.js';
import { LabScanRequestsRepository } from '../lab-scan-requests/lab-scan-requests.repository.js';
import { RequestsToPrice } from '../lab-scan-requests/requests-to-price.js';
import type { OfferInput, SendOffers } from '../offers/offers.schemas.js';
import { OffersService } from '../offers/offers.service.js';
import {
  ProvidersService,
  type BranchOfProvider,
} from '../providers/providers.service.js';
import { distanceKm, type Point } from '../shared/distance.js';
import type { BranchPriceDocument } from './branch-price.schema.js';
import { firstSlot } from './first-slot.js';
import { pickOffers, type Candidate } from './pick-offers.js';
import { PricesService } from './prices.service.js';

const validFor = 24 * 60 * 60 * 1000;
type VisitInput = OfferInput['visits'][number];
type PricedPlace = Candidate & { visit: VisitInput };

/** Makes offers from the branches' own price lists. The place still has to agree. */
@Injectable()
export class PriceListOffersService implements OnModuleInit {
  constructor(
    private readonly prices: PricesService,
    private readonly providers: ProvidersService,
    private readonly areas: AreasService,
    private readonly requests: LabScanRequestsRepository,
    private readonly bookings: BookingsRepository,
    private readonly offers: OffersService,
    private readonly requestsToPrice: RequestsToPrice,
  ) {}

  onModuleInit(): void {
    this.requestsToPrice.listen((reference) => this.answer(reference));
  }

  /**
   * Answers a request at once when the patient chose every item by name. A
   * prescription is read by a person first, so those wait for operations.
   */
  async answer(reference: string): Promise<void> {
    const request = await this.find(reference);
    const isWaiting = ['submitted', 'in_review'].includes(request.status);
    if (!isWaiting || request.attachmentCount > 0) return;
    // Price lists hold the price without contrast.
    if (
      request.items.some(({ contrast }) => contrast && contrast !== 'without')
    ) {
      return;
    }
    const input = await this.suggestFor(request);
    if (input.offers.length > 0) await this.offers.publish(reference, input);
  }

  /** For operations to check, change and send. */
  async suggest(reference: string): Promise<SendOffers> {
    return this.suggestFor(await this.find(reference));
  }

  private async find(reference: string): Promise<LabScanRequestDocument> {
    const request = await this.requests.findByReference(reference);
    if (!request) throw new ApiException('request_not_found');
    return request;
  }

  private async suggestFor(
    request: LabScanRequestDocument,
  ): Promise<SendOffers> {
    const wanted = await this.offers.itemsToOffer(request);
    const area = (await this.areas.activeById()).get(request.areaId.toString());
    const prices = await this.prices.fresh(wanted.map(({ slug }) => slug));
    const refusals = (await this.bookings.listForRequest(request._id)).filter(
      ({ status }) => status === 'declined',
    );
    const branches = await this.providers.listBranches({
      _id: {
        $in: prices.map(({ branchId }) => branchId),
        $nin: refusals.map(({ visit }) => visit.branchId),
      },
      verified: true,
    });
    const groups = (['test', 'scan'] as const)
      .map((kind) => wanted.filter((item) => item.kind === kind))
      .filter((items) => items.length > 0)
      .map((items) =>
        branches.flatMap((place) => {
          const found = area && price(place, items, prices, request, area);
          return found ? [found] : [];
        }),
      );
    return {
      expiresAt: new Date(Date.now() + validFor).toISOString(),
      offers: pickOffers(groups, request.wantedBranchId?.toString()).map(
        (offer) => ({
          distanceKm: Math.max(...offer.map((place) => place.distanceKm)),
          visits: offer.map((place) => (place as PricedPlace).visit),
        }),
      ),
    };
  }
}

/** Null unless the branch can do every item, at a time it is open. */
function price(
  { branch }: BranchOfProvider,
  items: RequestedItem[],
  prices: BranchPriceDocument[],
  request: LabScanRequestDocument,
  from: Point,
): PricedPlace | null {
  const own = new Map(
    prices
      .filter((row) => row.branchId.equals(branch._id))
      .map((row) => [row.slug, row]),
  );
  const slotAt = branch.hours && firstSlot(branch.hours, request.preferredDate);
  const atHome = request.homeCollection && items[0].kind === 'test';
  const homeCollectionFee = atHome ? branch.homeCollectionFee : undefined;
  if (!slotAt || (atHome && homeCollectionFee === undefined)) return null;
  if (!items.every(({ slug }) => own.has(slug))) return null;

  const lines = items.map(({ slug, side }) => ({
    slug,
    side,
    price: own.get(slug)!.price,
  }));
  const note = (field: 'exclusions' | 'preparation') => {
    const notes = items.map(({ slug }) => own.get(slug)![field]);
    const text = [...new Set(notes.filter(Boolean))].join('، ');
    return text ? { ar: text } : undefined;
  };
  return {
    branchId: branch._id.toString(),
    total: lines.reduce(
      (sum, line) => sum + line.price,
      homeCollectionFee ?? 0,
    ),
    slotAt: slotAt.getTime(),
    distanceKm: distanceKm(from, branch),
    visit: {
      branchId: branch._id.toString(),
      slotAt: slotAt.toISOString(),
      lines,
      homeCollectionFee,
      exclusions: note('exclusions'),
      preparation: note('preparation'),
    },
  };
}
