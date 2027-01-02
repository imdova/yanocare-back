import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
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
import {
  approveDraftSchema,
  saveDraftSchema,
  type ApproveDraft,
  type SaveDraft,
} from './safety-questions.schemas.js';
import {
  SafetyQuestionsService,
  type SafetyQuestionsResponse,
} from './safety-questions.service.js';

@Controller('admin/safety-questions')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class SafetyQuestionsController {
  constructor(
    private readonly questions: SafetyQuestionsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The approved questions, and the draft' })
  get(): Promise<SafetyQuestionsResponse> {
    return this.questions.get();
  }

  @Put('draft')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Save the whole draft, in its new order' })
  async save(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: saveDraftSchema }) body: SaveDraft,
  ): Promise<void> {
    await this.questions.saveDraft(body);
    await this.audit.record(admin._id, 'safety_changed', 'draft');
  }

  @Delete('draft')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Go back to the approved version' })
  async discard(@CurrentUser() admin: UserDocument): Promise<void> {
    await this.questions.discardDraft();
    await this.audit.record(admin._id, 'safety_changed', 'discarded');
  }

  @Post('approve')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Record the approval of a radiologist' })
  async approve(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: approveDraftSchema }) body: ApproveDraft,
  ): Promise<void> {
    await this.questions.approve(admin._id, body);
    await this.audit.record(admin._id, 'safety_changed', 'approved');
  }
}
