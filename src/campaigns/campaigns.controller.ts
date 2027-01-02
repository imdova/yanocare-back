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
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  addCampaignSchema,
  saveCampaignSchema,
  setSpentSchema,
  type AddCampaign,
  type SaveCampaign,
  type SetSpent,
} from './campaigns.schemas.js';
import {
  CampaignsService,
  type CampaignFile,
  type CampaignList,
} from './campaigns.service.js';

const CampaignId = () => Param('id', { schema: objectIdSchema });

@Controller('campaigns')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class CampaignsController {
  constructor(
    private readonly campaigns: CampaignsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Every campaign, what it cost and what it brought' })
  list(): Promise<CampaignList> {
    return this.campaigns.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'One campaign, with the areas it reached' })
  get(
    @CurrentUser() user: UserDocument,
    @CampaignId() id: string,
  ): Promise<CampaignFile> {
    return this.campaigns.get(id, user.roles.includes('admin'));
  }

  @Post()
  @ApiOperation({ summary: 'Write down a campaign and get its link' })
  async add(
    @CurrentUser() user: UserDocument,
    @Body({ schema: addCampaignSchema }) input: AddCampaign,
  ): Promise<{ id: string }> {
    const id = await this.campaigns.add(input);
    await this.audit.record(user._id, 'campaign_changed', id);
    return { id };
  }

  @Put(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change its details. Its link code stays the same' })
  async save(
    @CurrentUser() user: UserDocument,
    @CampaignId() id: string,
    @Body({ schema: saveCampaignSchema }) input: SaveCampaign,
  ): Promise<void> {
    await this.campaigns.save(id, input);
    await this.audit.record(user._id, 'campaign_changed', id);
  }

  @Put(':id/spent')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'All that was spent on it until now' })
  async setSpent(
    @CurrentUser() user: UserDocument,
    @CampaignId() id: string,
    @Body({ schema: setSpentSchema }) { spent }: SetSpent,
  ): Promise<void> {
    await this.campaigns.setSpent(id, spent);
    await this.audit.record(user._id, 'campaign_changed', id);
  }

  @Post(':id/stop')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Mark it as ended. Its requests still count' })
  async stop(
    @CurrentUser() user: UserDocument,
    @CampaignId() id: string,
  ): Promise<void> {
    await this.campaigns.stop(id);
    await this.audit.record(user._id, 'campaign_changed', id);
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Take back a stop' })
  async resume(
    @CurrentUser() user: UserDocument,
    @CampaignId() id: string,
  ): Promise<void> {
    await this.campaigns.resume(id);
    await this.audit.record(user._id, 'campaign_changed', id);
  }
}
