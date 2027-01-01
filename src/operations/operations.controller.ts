import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import type { CampaignCount } from '../lab-scan-requests/lab-scan-requests.repository.js';
import { referenceSchema } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { RequestReviewService } from '../lab-scan-requests/request-review.service.js';
import { PatientNotifier } from '../notifications/patient-notifier.js';
import {
  toOffersResponse,
  type OffersResponse,
} from '../offers/offers.response.js';
import { sendOffersSchema, type SendOffers } from '../offers/offers.schemas.js';
import { OffersService } from '../offers/offers.service.js';
import {
  toBranchResponse,
  type BranchResponse,
} from '../providers/branch.response.js';
import { itemKindOf } from '../providers/provider.schema.js';
import { ProvidersService } from '../providers/providers.service.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  RequestQueueService,
  type QueueResponse,
  type RequestFileResponse,
} from './request-queue.service.js';
import { RequestTeamService } from './request-team.service.js';
import {
  askQuestionSchema,
  ownerFilterSchema,
  queueGroupSchema,
  setItemsSchema,
  type AskQuestion,
  type OwnerFilter,
  type QueueGroup,
  type SetItems,
} from './operations.schemas.js';

/** What the operations team sees and does, from a new request to its offers. */
@Controller('ops')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class OperationsController {
  constructor(
    private readonly queue: RequestQueueService,
    private readonly providers: ProvidersService,
    private readonly review: RequestReviewService,
    private readonly offers: OffersService,
    private readonly notifier: PatientNotifier,
    private readonly team: RequestTeamService,
  ) {}

  @Get('requests')
  @ApiOperation({ summary: 'Requests by who has the next step' })
  list(
    @CurrentUser() user: UserDocument,
    @Query('group', { schema: queueGroupSchema }) group: QueueGroup,
    @Query('owner', { schema: ownerFilterSchema }) owner: OwnerFilter,
  ): Promise<QueueResponse> {
    return this.queue.list(user._id, group, owner);
  }

  @Get('requests/:reference')
  @ApiOperation({ summary: 'Everything about one request' })
  get(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
  ): Promise<RequestFileResponse> {
    return this.queue.get(user._id, reference);
  }

  @Get('campaigns')
  @ApiOperation({ summary: 'What each advert brought' })
  campaigns(): Promise<CampaignCount[]> {
    return this.queue.campaigns();
  }

  @Get('attachments/:id')
  @Header('Cache-Control', 'no-store')
  // The website is another origin on the same site, and shows the photo.
  @Header('Cross-Origin-Resource-Policy', 'same-site')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  @ApiOperation({ summary: 'Open a prescription. Every view is logged' })
  async openPrescription(
    @CurrentUser() user: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<StreamableFile> {
    const { content, type } = await this.queue.openPrescription(user, id);
    return new StreamableFile(content, { type, disposition: 'inline' });
  }

  @Get('branches')
  @ApiOperation({ summary: 'Verified branches that can be offered' })
  async branches(): Promise<BranchResponse[]> {
    return (await this.providers.listBranches({ verified: true }))
      .filter(({ provider }) => itemKindOf[provider.type])
      .map(toBranchResponse);
  }

  @Put('requests/:reference/items')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Save the items read from the prescription' })
  async setItems(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: setItemsSchema }) { items }: SetItems,
  ): Promise<void> {
    await this.review.setItems(user._id, reference, items);
    await this.team.takeIfFree(user._id, reference);
  }

  @Post('requests/:reference/question')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Ask the patient about an unclear line' })
  async ask(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: askQuestionSchema }) { question }: AskQuestion,
  ): Promise<void> {
    const request = await this.review.ask(user._id, reference, question);
    await this.team.takeIfFree(user._id, reference);
    await this.notifier.notify(request, 'question');
  }

  @Post('requests/:reference/offers')
  @ApiOperation({ summary: 'Send up to three offers to the patient' })
  async sendOffers(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: sendOffersSchema }) input: SendOffers,
  ): Promise<OffersResponse> {
    const quote = await this.offers.send(user._id, reference, input);
    await this.team.takeIfFree(user._id, reference);
    return toOffersResponse(quote);
  }
}
