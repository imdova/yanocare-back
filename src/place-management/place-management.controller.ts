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
import { PriceFile, sendPriceFile } from '../prices/price-file.js';
import {
  savePricesSchema,
  visitDetailsSchema,
  type SavePrices,
  type VisitDetails,
} from '../prices/prices.schemas.js';
import {
  PricesService,
  type PriceFileResult,
  type PriceList,
} from '../prices/prices.service.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { OwnPlaceService, type OwnPlace } from './own-place.service.js';

const BranchId = () => Param('branchId', { schema: objectIdSchema });

/** A manager keeps the hours and prices of their own branches. */
@Controller('place')
@UseGuards(SessionGuard, RolesGuard)
@Roles('place_manager')
export class PlaceManagementController {
  constructor(
    private readonly place: OwnPlaceService,
    private readonly prices: PricesService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'My place and its branches' })
  get(@CurrentUser() manager: UserDocument): Promise<OwnPlace> {
    return this.place.get(manager);
  }

  @Put('branches/:branchId/visits')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Opening hours, insurance, and the home visit fee of a lab',
  })
  async setVisits(
    @CurrentUser() manager: UserDocument,
    @BranchId() branchId: string,
    @Body({ schema: visitDetailsSchema }) details: VisitDetails,
  ): Promise<void> {
    await this.place.setVisits(manager, branchId, details);
    await this.audit.record(manager._id, 'branch_changed', branchId);
  }

  @Get('branches/:branchId/prices')
  @ApiOperation({
    summary: 'Every item the branch could offer, with its price',
  })
  async list(
    @CurrentUser() manager: UserDocument,
    @BranchId() branchId: string,
  ): Promise<PriceList> {
    await this.place.require(manager, branchId);
    return this.prices.list(branchId);
  }

  @Put('branches/:branchId/prices')
  @ApiOperation({ summary: 'Save the items that changed. Others stay' })
  async save(
    @CurrentUser() manager: UserDocument,
    @BranchId() branchId: string,
    @Body({ schema: savePricesSchema }) { prices }: SavePrices,
  ): Promise<PriceFileResult> {
    await this.place.require(manager, branchId);
    return this.prices.save(branchId, prices, manager._id);
  }

  @Post('branches/:branchId/prices/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The prices are still right today' })
  async confirm(
    @CurrentUser() manager: UserDocument,
    @BranchId() branchId: string,
  ): Promise<void> {
    await this.place.require(manager, branchId);
    await this.prices.confirm(branchId, manager._id);
  }

  @Get('branches/:branchId/prices/file')
  @ApiOperation({ summary: 'An Excel file to fill in, with today’s prices' })
  async download(
    @CurrentUser() manager: UserDocument,
    @BranchId() branchId: string,
  ): Promise<StreamableFile> {
    await this.place.require(manager, branchId);
    return sendPriceFile(await this.prices.sheet(branchId));
  }

  @Post('branches/:branchId/prices/file/check')
  @HttpCode(HttpStatus.OK)
  @PriceFile()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'What the file would change. Saves nothing' })
  async checkFile(
    @CurrentUser() manager: UserDocument,
    @BranchId() branchId: string,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<PriceFileResult> {
    await this.place.require(manager, branchId);
    if (!file) throw new ApiException('price_file_invalid');
    return this.prices.check(branchId, file.buffer);
  }

  @Post('branches/:branchId/prices/file/save')
  @HttpCode(HttpStatus.OK)
  @PriceFile()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Save the file, if no row needs correcting' })
  async saveFile(
    @CurrentUser() manager: UserDocument,
    @BranchId() branchId: string,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<PriceFileResult> {
    await this.place.require(manager, branchId);
    if (!file) throw new ApiException('price_file_invalid');
    return this.prices.saveFile(branchId, file.buffer, manager._id);
  }
}
