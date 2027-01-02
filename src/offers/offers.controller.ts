import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { PatientGuard } from '../auth/patient.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { referenceSchema } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { RequestsToPrice } from '../lab-scan-requests/requests-to-price.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { SafetyQuestionsService } from '../safety-questions/safety-questions.service.js';
import { acceptOfferSchema, type AcceptOffer } from './offers.schemas.js';
import { toOffersResponse, type OffersResponse } from './offers.response.js';
import { OffersService } from './offers.service.js';

@Controller('requests/:reference/offers')
@UseGuards(PatientGuard)
export class OffersController {
  constructor(
    private readonly offers: OffersService,
    private readonly requestsToPrice: RequestsToPrice,
    private readonly safety: SafetyQuestionsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Up to three offers for my request' })
  async get(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
  ): Promise<OffersResponse> {
    const quote = await this.offers.getCurrent(user._id, reference);
    if (!quote) throw new ApiException('offers_not_ready');
    return toOffersResponse(quote, await this.safety.approved());
  }

  @Post('refresh')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Ask for new prices' })
  async refresh(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
  ): Promise<void> {
    await this.offers.refresh(user._id, reference);
    await this.requestsToPrice.announce(reference);
  }

  @Post(':offerId/accept')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Choose an offer' })
  accept(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Param('offerId', { schema: objectIdSchema }) offerId: string,
    @Body({ schema: acceptOfferSchema }) { safety }: AcceptOffer,
  ): Promise<void> {
    return this.offers.accept(user._id, reference, offerId, safety);
  }
}
