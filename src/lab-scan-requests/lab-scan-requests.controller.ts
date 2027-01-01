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
  toLabScanRequestResponse,
  type LabScanRequestResponse,
} from './lab-scan-request.response.js';
import {
  answerSchema,
  createLabScanRequestSchema,
  referenceSchema,
  type Answer,
  type CreateLabScanRequest,
} from './lab-scan-requests.schemas.js';
import { LabScanRequestsService } from './lab-scan-requests.service.js';
import {
  maxPrescriptionBytes,
  maxPrescriptionFiles,
} from './prescription-file.js';
import { RequestsToPrice } from './requests-to-price.js';
import { RequestReviewService } from './request-review.service.js';

/** The guard runs before the files are read, so strangers cannot upload. */
@Controller('requests')
@UseGuards(PatientGuard)
export class LabScanRequestsController {
  constructor(
    private readonly requests: LabScanRequestsService,
    private readonly review: RequestReviewService,
    private readonly requestsToPrice: RequestsToPrice,
  ) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Send a request for lab tests and scans' })
  @UseInterceptors(
    FilesInterceptor('photos', maxPrescriptionFiles, {
      limits: { fileSize: maxPrescriptionBytes, fields: 1 },
    }),
  )
  async submit(
    @CurrentUser() user: UserDocument,
    @Body('request', { schema: createLabScanRequestSchema })
    input: CreateLabScanRequest,
    @UploadedFiles() photos: Express.Multer.File[] = [],
  ): Promise<LabScanRequestResponse> {
    const { reference } = await this.requests.submit(
      user._id,
      input,
      photos.map((photo) => photo.buffer),
    );
    await this.requestsToPrice.announce(reference);
    return toLabScanRequestResponse(
      await this.requests.get(user._id, reference),
    );
  }

  @Get()
  @ApiOperation({ summary: 'My requests, newest first' })
  async list(
    @CurrentUser() user: UserDocument,
  ): Promise<LabScanRequestResponse[]> {
    return (await this.requests.list(user._id)).map(toLabScanRequestResponse);
  }

  @Get(':reference')
  @ApiOperation({ summary: 'One of my requests' })
  async get(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
  ): Promise<LabScanRequestResponse> {
    return toLabScanRequestResponse(
      await this.requests.get(user._id, reference),
    );
  }

  @Post(':reference/answer')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Answer the question about my prescription' })
  answer(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: answerSchema }) { answer }: Answer,
  ): Promise<void> {
    return this.review.answer(user._id, reference, answer);
  }
}
