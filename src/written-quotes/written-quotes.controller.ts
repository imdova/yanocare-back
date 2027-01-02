import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { PatientGuard } from '../auth/patient.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import {
  maxPrescriptionBytes,
  maxPrescriptionFiles,
} from '../lab-scan-requests/prescription-file.js';
import {
  toQuoteResponse,
  type QuoteRequestResponse,
} from './quote-request.response.js';
import {
  chooseQuoteSchema,
  createQuoteRequestSchema,
  quoteReferenceSchema,
  type ChooseQuote,
  type CreateQuoteRequest,
} from './written-quotes.schemas.js';
import { WrittenQuotesService } from './written-quotes.service.js';

@Controller('quote-requests')
@UseGuards(PatientGuard)
export class QuoteRequestsController {
  constructor(private readonly quotes: WrittenQuotesService) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Ask for written prices for surgery or home care' })
  @UseInterceptors(
    FilesInterceptor('reports', maxPrescriptionFiles, {
      limits: { fileSize: maxPrescriptionBytes, fields: 1 },
    }),
  )
  async submit(
    @CurrentUser() user: UserDocument,
    @Body('request', { schema: createQuoteRequestSchema })
    input: CreateQuoteRequest,
    @UploadedFiles() reports: Express.Multer.File[] = [],
  ): Promise<QuoteRequestResponse> {
    const files = reports.map(({ buffer }) => buffer);
    return toQuoteResponse(await this.quotes.submit(user._id, input, files));
  }

  @Get()
  @ApiOperation({ summary: 'My requests, newest first' })
  async list(
    @CurrentUser() user: UserDocument,
  ): Promise<QuoteRequestResponse[]> {
    return (await this.quotes.listForPatient(user._id)).map(toQuoteResponse);
  }

  @Get(':reference')
  @ApiOperation({ summary: 'One request with its quotes' })
  async get(
    @CurrentUser() { _id: userId }: UserDocument,
    @Param('reference', { schema: quoteReferenceSchema }) reference: string,
  ): Promise<QuoteRequestResponse> {
    return toQuoteResponse(await this.quotes.get({ userId, reference }));
  }

  @Post(':reference/choose')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Call me about this quote' })
  choose(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: quoteReferenceSchema }) reference: string,
    @Body({ schema: chooseQuoteSchema }) { quoteId }: ChooseQuote,
  ): Promise<void> {
    return this.quotes.choose(user._id, reference, quoteId);
  }

  @Post(':reference/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'I no longer need this' })
  cancel(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: quoteReferenceSchema }) reference: string,
  ): Promise<void> {
    return this.quotes.cancel(user._id, reference);
  }
}
