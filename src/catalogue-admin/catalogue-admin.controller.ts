import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import {
  saveCatalogueItemSchema,
  type SaveCatalogueItem,
} from '../catalogue/catalogue.schemas.js';
import {
  CatalogueService,
  type CatalogueEntry,
  type MissedSearch,
} from '../catalogue/catalogue.service.js';
import { PriceBoardService } from '../prices/price-board.service.js';
import { ignoreSearchSchema } from './catalogue-admin.schemas.js';

export interface CatalogueAdminEntry extends CatalogueEntry {
  /** Where patients can have it today. */
  places: number;
}

@Controller('admin/catalogue')
@UseGuards(SessionGuard, RolesGuard)
@Roles('catalogue', 'admin')
export class CatalogueAdminController {
  constructor(
    private readonly catalogue: CatalogueService,
    private readonly prices: PriceBoardService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Every test and scan, and searches that found none',
  })
  async list(): Promise<{
    items: CatalogueAdminEntry[];
    emptySearches: MissedSearch[];
  }> {
    const [items, emptySearches, places] = await Promise.all([
      this.catalogue.listAll(),
      this.catalogue.listEmptySearches(),
      this.prices.countPlaces(),
    ]);
    return {
      items: items.map((item) => ({
        ...item,
        places: places.get(item.slug) ?? 0,
      })),
      emptySearches,
    };
  }

  @Post('searches/ignore')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Take words off the list of failed searches' })
  ignore(
    @Body({ schema: ignoreSearchSchema })
    { text }: z.infer<typeof ignoreSearchSchema>,
  ): Promise<void> {
    return this.catalogue.ignoreSearch(text);
  }

  @Post(':slug')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Add a test, a scan or a package' })
  async add(
    @CurrentUser() user: UserDocument,
    @Param('slug', { schema: slugSchema }) slug: string,
    @Body({ schema: saveCatalogueItemSchema }) input: SaveCatalogueItem,
  ): Promise<void> {
    await this.catalogue.add(slug, input);
    await this.audit.record(user._id, 'catalogue_changed', slug);
  }

  @Put(':slug')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change everything but the slug and the kind' })
  async change(
    @CurrentUser() user: UserDocument,
    @Param('slug', { schema: slugSchema }) slug: string,
    @Body({ schema: saveCatalogueItemSchema }) input: SaveCatalogueItem,
  ): Promise<void> {
    await this.catalogue.change(slug, input);
    await this.audit.record(user._id, 'catalogue_changed', slug);
  }
}
