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
import { objectIdSchema } from '../shared/object-id.schema.js';
import { QuoteDeskService, type QuoteFile } from './quote-desk.service.js';
import {
  askedStateSchema,
  askPlaceSchema,
  callResultSchema,
  cancelQuoteSchema,
  quoteReferenceSchema,
  quoteTurnSchema,
  sendQuotesSchema,
  type AskPlace,
  type CancelQuote,
  type QuoteTurn,
  type RecordCall,
  type SendQuotes,
  type SetAskedState,
} from './written-quotes.schemas.js';
import { WrittenQuotesService } from './written-quotes.service.js';

const Reference = () => Param('reference', { schema: quoteReferenceSchema });

/** Our team collects written quotes, and calls about the one that was chosen. */
@Controller('ops/quote-requests')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class QuoteDeskController {
  constructor(
    private readonly desk: QuoteDeskService,
    private readonly quotes: WrittenQuotesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Requests by whose turn it is' })
  list(
    @Query('turn', { schema: quoteTurnSchema }) turn: QuoteTurn,
  ): ReturnType<QuoteDeskService['list']> {
    return this.desk.list(turn);
  }

  @Get(':reference')
  @ApiOperation({ summary: 'Everything about one request' })
  get(@Reference() reference: string): Promise<QuoteFile> {
    return this.desk.get(reference);
  }

  @Get(':reference/files/:id')
  @Header('Cache-Control', 'no-store')
  @Header('Cross-Origin-Resource-Policy', 'same-site')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  @ApiOperation({ summary: 'Open a report. Every view is logged' })
  async openFile(
    @CurrentUser() user: UserDocument,
    @Reference() reference: string,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<StreamableFile> {
    const { content, type } = await this.quotes.openFile(
      user._id,
      reference,
      id,
    );
    return new StreamableFile(content, { type, disposition: 'inline' });
  }

  @Post(':reference/asked')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'We asked this place for a price' })
  askPlace(
    @CurrentUser() { _id }: UserDocument,
    @Reference() reference: string,
    @Body({ schema: askPlaceSchema }) input: AskPlace,
  ): Promise<void> {
    return this.quotes.askPlace(_id, reference, input);
  }

  @Put(':reference/asked/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'What the place said' })
  setAskedState(
    @CurrentUser() { _id }: UserDocument,
    @Reference() reference: string,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: askedStateSchema }) input: SetAskedState,
  ): Promise<void> {
    return this.quotes.setAskedState(_id, reference, id, input);
  }

  @Post(':reference/quotes')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Send the written quotes to the patient' })
  sendQuotes(
    @CurrentUser() { _id }: UserDocument,
    @Reference() reference: string,
    @Body({ schema: sendQuotesSchema }) input: SendQuotes,
  ): Promise<void> {
    return this.quotes.sendQuotes(_id, reference, input);
  }

  @Post(':reference/called')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'What came out of the call' })
  called(
    @CurrentUser() { _id }: UserDocument,
    @Reference() reference: string,
    @Body({ schema: callResultSchema }) input: RecordCall,
  ): Promise<void> {
    return this.quotes.recordCall(_id, reference, input);
  }

  @Post(':reference/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancel for the patient, and why' })
  cancel(
    @CurrentUser() { _id }: UserDocument,
    @Reference() reference: string,
    @Body({ schema: cancelQuoteSchema }) input: CancelQuote,
  ): Promise<void> {
    return this.quotes.cancelForPatient(_id, reference, input);
  }
}
