import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation } from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { maxPrescriptionBytes } from '../lab-scan-requests/prescription-file.js';
import { slugSchema } from '../shared/slug.schema.js';
import {
  DoctorFilesService,
  type DoctorFile,
  type DoctorRow,
} from './doctor-files.service.js';

/** Reading, and the licence. Everything else changes under `admin/doctors`. */
@Controller('admin/doctor-files')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class DoctorFilesController {
  constructor(
    private readonly files: DoctorFilesService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Every doctor, and how complete the file is' })
  list(): Promise<DoctorRow[]> {
    return this.files.list();
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Everything about one doctor' })
  get(
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<DoctorFile> {
    return this.files.get(slug);
  }

  @Post(':slug/licence')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: maxPrescriptionBytes } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'A photo or PDF of the licence. Replaces the last' })
  async saveLicence(
    @CurrentUser() admin: UserDocument,
    @Param('slug', { schema: slugSchema }) slug: string,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<void> {
    if (!file) throw new ApiException('file_invalid');
    await this.files.saveLicence(slug, file);
    await this.audit.record(admin._id, 'doctor_changed', slug);
  }

  @Get(':slug/licence')
  async openLicence(
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<StreamableFile> {
    const { content, type } = await this.files.openLicence(slug);
    return new StreamableFile(content, { type, disposition: 'inline' });
  }
}
