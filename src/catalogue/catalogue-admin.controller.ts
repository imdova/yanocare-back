import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import {
  saveCatalogueItemSchema,
  type SaveCatalogueItem,
} from './catalogue.schemas.js';
import { CatalogueService, type CatalogueEntry } from './catalogue.service.js';

@Controller('admin/catalogue')
@UseGuards(SessionGuard, RolesGuard)
@Roles('catalogue', 'admin')
export class CatalogueAdminController {
  constructor(
    private readonly catalogue: CatalogueService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Every test and scan, and searches that found none',
  })
  async list(): Promise<{
    items: CatalogueEntry[];
    emptySearches: { text: string; count: number }[];
  }> {
    const [items, empty] = await Promise.all([
      this.catalogue.listAll(),
      this.catalogue.listEmptySearches(),
    ]);
    return {
      items,
      emptySearches: empty.map(({ text, count }) => ({ text, count })),
    };
  }

  @Put(':slug')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Add or change a test or scan' })
  async save(
    @CurrentUser() user: UserDocument,
    @Param('slug', { schema: slugSchema }) slug: string,
    @Body({ schema: saveCatalogueItemSchema }) input: SaveCatalogueItem,
  ): Promise<void> {
    await this.catalogue.save(slug, input);
    await this.audit.record(user._id, 'catalogue_changed', slug);
  }
}
