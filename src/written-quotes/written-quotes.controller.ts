import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AreasService } from '../areas/areas.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { PatientGuard } from '../auth/patient.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import {
  maxPrescriptionBytes,
  maxPrescriptionFiles,
} from '../lab-scan-requests/prescription-file.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import type {
  QuoteRequest,
  QuoteRequestDocument,
} from './quote-request.schema.js';
import {
  chooseQuoteSchema,
  createQuoteRequestSchema,
  quoteGroupSchema,
  quoteReferenceSchema,
  sendQuotesSchema,
  type ChooseQuote,
  type CreateQuoteRequest,
  type QuoteGroup,
  type SendQuotes,
} from './written-quotes.schemas.js';
import { WrittenQuotesService } from './written-quotes.service.js';

interface QuoteRequestResponse extends Pick<
  QuoteRequest,
  'reference' | 'service' | 'need' | 'when' | 'status'
> {
  details: string | null;
  care: { type: string; hoursPerDay: number; days: number } | null;
  createdAt: string;
  statusSince: string;
  fileCount: number;
  /** Anything `null` or empty was not in the paper the place sent. */
  quotes: {
    id: string;
    place: string;
    doctor: string | null;
    total: number;
    includes: string[];
    excludes: string[];
    stay: string | null;
    validUntil: string | null;
  }[];
  chosenQuoteId: string | null;
}

interface StaffQuoteRequestResponse extends QuoteRequestResponse {
  files: { id: string; type: string }[];
  area: LocalizedText | null;
  patient: { name: string; mobile: string };
}

function toResponse(request: QuoteRequestDocument): QuoteRequestResponse {
  const { care } = request;
  return {
    reference: request.reference,
    service: request.service,
    need: request.need,
    details: request.details ?? null,
    care: care
      ? { type: care.type, hoursPerDay: care.hoursPerDay, days: care.days }
      : null,
    when: request.when,
    status: request.status,
    createdAt: request.createdAt.toISOString(),
    statusSince: request.statusSince.toISOString(),
    fileCount: request.files.length,
    quotes: request.quotes.map((quote) => ({
      id: quote._id.toString(),
      place: quote.place,
      doctor: quote.doctor ?? null,
      total: quote.total,
      includes: quote.includes,
      excludes: quote.excludes,
      stay: quote.stay ?? null,
      validUntil: quote.validUntil ?? null,
    })),
    chosenQuoteId: request.chosenQuoteId?.toString() ?? null,
  };
}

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
    return toResponse(await this.quotes.submit(user._id, input, files));
  }

  @Get()
  @ApiOperation({ summary: 'My requests, newest first' })
  async list(
    @CurrentUser() user: UserDocument,
  ): Promise<QuoteRequestResponse[]> {
    return (await this.quotes.listForPatient(user._id)).map(toResponse);
  }

  @Get(':reference')
  @ApiOperation({ summary: 'One request with its quotes' })
  async get(
    @CurrentUser() { _id: userId }: UserDocument,
    @Param('reference', { schema: quoteReferenceSchema }) reference: string,
  ): Promise<QuoteRequestResponse> {
    return toResponse(await this.quotes.get({ userId, reference }));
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

@Controller('ops/quote-requests')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class StaffQuoteRequestsController {
  constructor(
    private readonly quotes: WrittenQuotesService,
    private readonly records: PatientRecords,
    private readonly users: UsersService,
    private readonly areas: AreasService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Requests by what happens next' })
  async list(
    @Query('group', { schema: quoteGroupSchema }) group: QuoteGroup,
  ): Promise<{
    counts: Record<QuoteGroup, number>;
    requests: StaffQuoteRequestResponse[];
  }> {
    const { requests, counts } = await this.quotes.listForStaff(group);
    const [names, mobiles, areas] = await Promise.all([
      this.records.namesOf(requests.map(({ patientId }) => patientId)),
      this.users.mobilesOf(requests.map(({ userId }) => userId)),
      this.areas.namesById(),
    ]);
    return {
      counts,
      requests: requests.map((request) => ({
        ...toResponse(request),
        files: request.files.map(({ _id, type }) => ({
          id: _id.toString(),
          type,
        })),
        area: areas.get(request.areaId.toString()) ?? null,
        patient: {
          name: names.get(request.patientId.toString()) ?? '',
          mobile: mobiles.get(request.userId.toString()) ?? '',
        },
      })),
    };
  }

  @Get(':reference/files/:id')
  @Header('Cache-Control', 'no-store')
  @Header('Cross-Origin-Resource-Policy', 'same-site')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  @ApiOperation({ summary: 'Open a report. Every view is logged' })
  async openFile(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: quoteReferenceSchema }) reference: string,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<StreamableFile> {
    const { content, type } = await this.quotes.openFile(
      user._id,
      reference,
      id,
    );
    return new StreamableFile(content, { type, disposition: 'inline' });
  }

  @Post(':reference/quotes')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Send the written quotes to the patient' })
  sendQuotes(
    @Param('reference', { schema: quoteReferenceSchema }) reference: string,
    @Body({ schema: sendQuotesSchema }) input: SendQuotes,
  ): Promise<void> {
    return this.quotes.sendQuotes(reference, input);
  }

  @Post(':reference/called')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Someone called the patient' })
  called(
    @Param('reference', { schema: quoteReferenceSchema }) reference: string,
  ): Promise<void> {
    return this.quotes.close(reference);
  }
}
