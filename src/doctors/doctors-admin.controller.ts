import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import {
  saveDoctorSchema,
  saveScheduleSchema,
  type SaveDoctor,
  type SaveSchedule,
} from './doctors.schemas.js';
import { DoctorsService } from './doctors.service.js';
import { specialties } from './specialties.js';

const verifySchema = z.strictObject({ verified: z.boolean() });
const activeSchema = z.strictObject({ active: z.boolean() });

export interface DoctorName {
  slug: string;
  name: LocalizedText;
  specialty: LocalizedText;
  verified: boolean;
}

@Controller('admin/doctors')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class DoctorsAdminController {
  constructor(
    private readonly doctors: DoctorsService,
    private readonly audit: AuditService,
  ) {}

  /** Operations choose who answered a question. Only administrators change it. */
  @Get()
  @Roles('operations', 'admin')
  @ApiOperation({
    summary: 'The name of every doctor, shown to patients or not',
  })
  async list(): Promise<DoctorName[]> {
    return (await this.doctors.listDoctors()).map((doctor) => ({
      slug: doctor.slug,
      name: { ar: doctor.nameAr, en: doctor.nameEn },
      specialty: specialties[doctor.specialty].name,
      verified: doctor.verified,
    }));
  }

  @Put(':slug')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Add or change a doctor' })
  async save(
    @CurrentUser() admin: UserDocument,
    @Param('slug', { schema: slugSchema }) slug: string,
    @Body({ schema: saveDoctorSchema }) input: SaveDoctor,
  ): Promise<void> {
    await this.doctors.saveDoctor(slug, input);
    await this.audit.record(admin._id, 'doctor_changed', slug);
  }

  @Put(':slug/verified')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Show or hide a doctor after a licence check' })
  async verify(
    @CurrentUser() admin: UserDocument,
    @Param('slug', { schema: slugSchema }) slug: string,
    @Body({ schema: verifySchema }) { verified }: z.infer<typeof verifySchema>,
  ): Promise<void> {
    await this.doctors.setVerified(slug, verified);
    await this.audit.record(
      admin._id,
      verified ? 'doctor_opened' : 'doctor_closed',
      slug,
    );
  }

  @Put(':slug/clinics/:branchId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Put a doctor at a clinic, with prices and hours' })
  async practice(
    @CurrentUser() admin: UserDocument,
    @Param('slug', { schema: slugSchema }) slug: string,
    @Param('branchId', { schema: objectIdSchema }) branchId: string,
    @Body({ schema: saveScheduleSchema }) schedule: SaveSchedule,
  ): Promise<void> {
    await this.doctors.savePractice(slug, branchId, schedule);
    await this.audit.record(admin._id, 'doctor_changed', slug);
  }

  @Put(':slug/clinics/:branchId/active')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop or start the work of a doctor at a clinic' })
  async setActive(
    @CurrentUser() admin: UserDocument,
    @Param('slug', { schema: slugSchema }) slug: string,
    @Param('branchId', { schema: objectIdSchema }) branchId: string,
    @Body({ schema: activeSchema }) { active }: z.infer<typeof activeSchema>,
  ): Promise<void> {
    await this.doctors.setActive(slug, branchId, active);
    await this.audit.record(admin._id, 'doctor_changed', slug);
  }
}
