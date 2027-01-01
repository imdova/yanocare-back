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
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import {
  toDoctorResponse,
  toScheduleResponse,
  type DoctorResponse,
  type ScheduleResponse,
} from './doctor.response.js';
import {
  saveDoctorSchema,
  saveScheduleSchema,
  type SaveDoctor,
  type SaveSchedule,
} from './doctors.schemas.js';
import { DoctorsService } from './doctors.service.js';

const verifySchema = z.strictObject({ verified: z.boolean() });

export interface ManagedDoctor extends DoctorResponse {
  licenceNumber: string;
  verified: boolean;
  practices: ScheduleResponse[];
}

@Controller('admin/doctors')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class DoctorsAdminController {
  constructor(
    private readonly doctors: DoctorsService,
    private readonly areas: AreasService,
    private readonly audit: AuditService,
  ) {}

  /** Operations choose who answered a question. Only administrators change it. */
  @Get()
  @Roles('operations', 'admin')
  @ApiOperation({ summary: 'Every doctor, shown to patients or not' })
  async list(): Promise<ManagedDoctor[]> {
    const [doctors, practices, areas] = await Promise.all([
      this.doctors.listDoctors(),
      this.doctors.load({}),
      this.areas.activeById(),
    ]);
    return doctors.map((doctor) => ({
      ...toDoctorResponse(doctor),
      licenceNumber: doctor.licenceNumber,
      verified: doctor.verified,
      practices: practices
        .filter((found) => found.doctor._id.equals(doctor._id))
        .map((found) => toScheduleResponse(found, areas)),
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
    await this.audit.record(admin._id, 'doctor_changed', slug);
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
}
