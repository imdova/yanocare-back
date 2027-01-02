import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  type StreamableFile,
} from '@nestjs/common';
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
import { ProvidersService } from '../providers/providers.service.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import { PriceListOffersService } from './price-list-offers.service.js';
import { PriceFile, sendPriceFile } from './price-file.js';
import {
  PriceBoardService,
  type ComparedItem,
  type ItemComparison,
  type PriceChangeEntry,
  type PricedBranch,
} from './price-board.service.js';
import {
  savePricesSchema,
  visitDetailsSchema,
  type SavePrices,
  type VisitDetails,
} from './prices.schemas.js';
import {
  PricesService,
  type PlacePrice,
  type PriceFileResult,
  type PriceList,
  type PriceRange,
} from './prices.service.js';

export interface PackageResponse {
  slug: string;
  name: LocalizedText;
  audience: string | null;
  tests: { slug: string; name: LocalizedText }[];
  prices: PlacePrice[];
}

const BranchId = () => Param('branchId', { schema: objectIdSchema });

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
    private readonly board: PriceBoardService,
    private readonly providers: ProvidersService,
    private readonly priceListOffers: PriceListOffersService,
    private readonly audit: AuditService,
  ) {}

  @Get('price-lists')
  @ApiOperation({ summary: 'Every branch, its hours and how many prices' })
  branches(): Promise<PricedBranch[]> {
    return this.board.branches();
  }

  @Get('priced-items')
  @ApiOperation({ summary: 'Every item, and what places charge for it' })
  compare(): Promise<ComparedItem[]> {
    return this.board.compare();
  }

  @Get('priced-items/:slug')
  @ApiOperation({ summary: 'One item in every place, and its last changes' })
  compareOne(
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<ItemComparison> {
    return this.board.compareOne(slug);
  }

  @Get('price-lists/:branchId')
  branch(@BranchId() branchId: string): Promise<PricedBranch> {
    return this.board.branch(branchId);
  }

  @Get('price-lists/:branchId/changes')
  @ApiOperation({ summary: 'What changed, who changed it, latest first' })
  changes(@BranchId() branchId: string): Promise<PriceChangeEntry[]> {
    return this.board.changes(branchId);
  }

  @Get('price-lists/:branchId/prices')
  @ApiOperation({
    summary: 'Every item the branch could offer, with its price',
  })
  list(@BranchId() branchId: string): Promise<PriceList> {
    return this.prices.list(branchId);
  }

  @Put('price-lists/:branchId/prices')
  @ApiOperation({ summary: 'Save the items that changed. Others stay' })
  savePrices(
    @CurrentUser() user: UserDocument,
    @BranchId() branchId: string,
    @Body({ schema: savePricesSchema }) { prices }: SavePrices,
  ): Promise<PriceFileResult> {
    return this.prices.save(branchId, prices, user._id);
  }

  @Post('price-lists/:branchId/prices/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The place told us its prices are still right' })
  confirm(
    @CurrentUser() user: UserDocument,
    @BranchId() branchId: string,
  ): Promise<void> {
    return this.prices.confirm(branchId, user._id);
  }

  @Put('price-lists/:branchId/visits')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Opening hours, the home collection fee and insurance',
  })
  async setVisits(
    @CurrentUser() user: UserDocument,
    @BranchId() branchId: string,
    @Body({ schema: visitDetailsSchema })
    { hours, homeCollectionFee, insurers }: VisitDetails,
  ): Promise<void> {
    await this.providers.setVisitDetails(branchId, {
      hours,
      homeCollectionFee: homeCollectionFee ?? undefined,
      insurers,
    });
    await this.audit.record(user._id, 'branch_changed', branchId);
  }

  @Get('price-lists/:branchId/prices/file')
  @ApiOperation({ summary: 'An Excel file to fill in, with today’s prices' })
  async download(@BranchId() branchId: string): Promise<StreamableFile> {
    return sendPriceFile(await this.prices.sheet(branchId));
  }

  @Post('price-lists/:branchId/prices/file/check')
  @HttpCode(HttpStatus.OK)
  @PriceFile()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'What the file would change. Saves nothing' })
  check(
    @BranchId() branchId: string,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<PriceFileResult> {
    if (!file) throw new ApiException('price_file_invalid');
    return this.prices.check(branchId, file.buffer);
  }

  @Post('price-lists/:branchId/prices/file/save')
  @HttpCode(HttpStatus.OK)
  @PriceFile()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Save the file, if no row needs correcting' })
  save(
    @CurrentUser() user: UserDocument,
    @BranchId() branchId: string,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<PriceFileResult> {
    if (!file) throw new ApiException('price_file_invalid');
    return this.prices.saveFile(branchId, file.buffer, user._id);
  }

  @Get('requests/:reference/suggested-offers')
  @ApiOperation({ summary: 'Offers made from the price lists, to check first' })
  suggest(
    @Param('reference', { schema: referenceSchema }) reference: string,
  ): Promise<SendOffers> {
    return this.priceListOffers.suggest(reference);
  }
}
