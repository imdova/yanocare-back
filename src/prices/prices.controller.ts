import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation } from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { CatalogueService } from '../catalogue/catalogue.service.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { referenceSchema } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import type { SendOffers } from '../offers/offers.schemas.js';
import {
  toBranchResponse,
  type BranchResponse,
} from '../providers/branch.response.js';
import { itemKindOf } from '../providers/provider.schema.js';
import { ProvidersService } from '../providers/providers.service.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import { PriceListOffersService } from './price-list-offers.service.js';
import { visitDetailsSchema, type VisitDetails } from './prices.schemas.js';
import {
  PricesService,
  type PlacePrice,
  type PriceFileResult,
  type PriceRange,
} from './prices.service.js';

const sheetType =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PriceFile = () =>
  UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }),
  );

export interface PricedBranchResponse extends BranchResponse {
  hours: VisitDetails['hours'] | null;
  homeCollectionFee: number | null;
  prices: { count: number; checkedAt: Date } | null;
}

export interface PackageResponse {
  slug: string;
  name: LocalizedText;
  audience: string | null;
  tests: { slug: string; name: LocalizedText }[];
  prices: PlacePrice[];
}

@Controller('packages')
export class PackagesController {
  constructor(
    private readonly catalogue: CatalogueService,
    private readonly prices: PricesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Check-up packages, every test, and who offers them',
  })
  async list(): Promise<PackageResponse[]> {
    const items = await this.catalogue.listOrderable('test');
    const names = new Map(items.map(({ slug, name }) => [slug, name]));
    const packages = items.filter(({ includes }) => includes.length > 0);
    const prices = await this.prices.byPlace(packages.map(({ slug }) => slug));
    return packages.map(({ slug, name, audience, includes }) => ({
      slug,
      name,
      audience,
      tests: includes.flatMap((test) => {
        const found = names.get(test);
        return found ? [{ slug: test, name: found }] : [];
      }),
      prices: prices.get(slug) ?? [],
    }));
  }
}

@Controller('catalogue/items/:slug/prices')
export class ItemPricesController {
  constructor(private readonly prices: PricesService) {}

  @Get()
  @ApiOperation({ summary: 'The lowest and highest price today, if any' })
  async range(
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<{ range: PriceRange | null }> {
    return { range: await this.prices.range(slug) };
  }
}

/** The team keeps each branch's hours and prices, as the branch gives them. */
@Controller('ops')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class PricesController {
  constructor(
    private readonly prices: PricesService,
    private readonly providers: ProvidersService,
    private readonly priceListOffers: PriceListOffersService,
    private readonly audit: AuditService,
  ) {}

  @Get('price-lists')
  @ApiOperation({ summary: 'Every branch, its hours and how many prices' })
  async branches(): Promise<PricedBranchResponse[]> {
    const [branches, summaries] = await Promise.all([
      this.providers.listBranches({}),
      this.prices.summaries(),
    ]);
    const priced = branches.filter(({ provider }) => itemKindOf[provider.type]);
    return priced.map((place) => ({
      ...toBranchResponse(place),
      hours: place.branch.hours ?? null,
      homeCollectionFee: place.branch.homeCollectionFee ?? null,
      prices: summaries.get(place.branch._id.toString()) ?? null,
    }));
  }

  @Put('price-lists/:branchId/visits')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Opening hours and the home collection fee' })
  async setVisits(
    @CurrentUser() user: UserDocument,
    @Param('branchId', { schema: objectIdSchema }) branchId: string,
    @Body({ schema: visitDetailsSchema })
    { hours, homeCollectionFee }: VisitDetails,
  ): Promise<void> {
    await this.providers.setVisitDetails(branchId, {
      hours,
      homeCollectionFee: homeCollectionFee ?? undefined,
    });
    await this.audit.record(user._id, 'branch_changed', branchId);
  }

  @Get('price-lists/:branchId/file')
  @ApiOperation({ summary: 'An Excel file to fill in, with today’s prices' })
  async download(
    @Param('branchId', { schema: objectIdSchema }) branchId: string,
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.prices.sheet(branchId), {
      type: sheetType,
      disposition: 'attachment; filename="yano-care-prices.xlsx"',
    });
  }

  @Post('price-lists/:branchId/check')
  @HttpCode(HttpStatus.OK)
  @PriceFile()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'What the file would change. Saves nothing' })
  check(
    @Param('branchId', { schema: objectIdSchema }) branchId: string,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<PriceFileResult> {
    if (!file) throw new ApiException('price_file_invalid');
    return this.prices.check(branchId, file.buffer);
  }

  @Post('price-lists/:branchId/save')
  @HttpCode(HttpStatus.OK)
  @PriceFile()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Save the file, if no row needs correcting' })
  save(
    @CurrentUser() user: UserDocument,
    @Param('branchId', { schema: objectIdSchema }) branchId: string,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<PriceFileResult> {
    if (!file) throw new ApiException('price_file_invalid');
    return this.prices.save(branchId, file.buffer, user._id);
  }

  @Get('requests/:reference/suggested-offers')
  @ApiOperation({ summary: 'Offers made from the price lists, to check first' })
  suggest(
    @Param('reference', { schema: referenceSchema }) reference: string,
  ): Promise<SendOffers> {
    return this.priceListOffers.suggest(reference);
  }
}
