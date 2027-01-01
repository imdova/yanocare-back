import {
  Body,
  Controller,
  Get,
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
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import {
  toLabScanRequestResponse,
  type LabScanRequestResponse,
} from './lab-scan-request.response.js';
import {
  createLabScanRequestSchema,
  referenceSchema,
  type CreateLabScanRequest,
} from './lab-scan-requests.schemas.js';
import { LabScanRequestsService } from './lab-scan-requests.service.js';
import {
  maxPrescriptionBytes,
  maxPrescriptionFiles,
} from './prescription-file.js';

/** The guard runs before the files are read, so strangers cannot upload. */
@Controller('requests')
@UseGuards(SessionGuard)
export class LabScanRequestsController {
  constructor(private readonly requests: LabScanRequestsService) {}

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
    return toLabScanRequestResponse(
      await this.requests.submit(
        user._id,
        input,
        photos.map((photo) => photo.buffer),
      ),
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
}
