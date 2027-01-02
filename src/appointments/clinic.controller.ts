import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import type { ScheduleResponse } from '../doctors/doctor.response.js';
import { declineSchema, type Decline } from '../bookings/bookings.schemas.js';
import {
  saveScheduleSchema,
  type SaveSchedule,
} from '../doctors/doctors.schemas.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  appointmentCodeSchema,
  clinicTabSchema,
  moveSchema,
  type ClinicTab,
  type Move,
} from './appointments.schemas.js';
import { AppointmentsService } from './appointments.service.js';
import { ClinicService, type ClinicResponse } from './clinic.service.js';

/** A clinic answers for its own doctors. Operations can answer for any. */
@Controller('clinic')
@UseGuards(SessionGuard, RolesGuard)
@Roles('provider', 'operations', 'admin')
export class ClinicController {
  constructor(
    private readonly clinic: ClinicService,
    private readonly appointments: AppointmentsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Roles('provider')
  @ApiOperation({ summary: 'Appointments and schedules at my branches' })
  open(
    @CurrentUser() user: UserDocument,
    @Query('tab', { schema: clinicTabSchema }) tab: ClinicTab,
    @Query('practice', { schema: objectIdSchema.optional() })
    practiceId?: string,
  ): Promise<ClinicResponse> {
    return this.clinic.open(user, tab, practiceId);
  }

  @Get('schedules')
  @Roles('place_manager')
  @ApiOperation({ summary: 'Hours and prices of the doctors at my branches' })
  schedules(@CurrentUser() user: UserDocument): Promise<ScheduleResponse[]> {
    return this.clinic.schedules(user);
  }

  @Put('schedules/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('place_manager', 'operations', 'admin')
  @ApiOperation({ summary: 'Hours, prices and days off of one doctor here' })
  async saveSchedule(
    @CurrentUser() user: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: saveScheduleSchema }) schedule: SaveSchedule,
  ): Promise<void> {
    await this.clinic.saveSchedule(user, id, schedule);
    await this.audit.record(user._id, 'doctor_changed', id);
  }

  @Post('appointments/:code/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Agree to the time and price' })
  confirm(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
  ): Promise<void> {
    return this.appointments.confirm({ actor, code });
  }

  @Post('appointments/:code/propose')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Offer another time' })
  propose(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
    @Body({ schema: moveSchema }) { slotAt }: Move,
  ): Promise<void> {
    return this.appointments.propose({ actor, code }, new Date(slotAt));
  }

  @Post('appointments/:code/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The doctor cannot take it' })
  decline(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
    @Body({ schema: declineSchema }) { reason }: Decline,
  ): Promise<void> {
    return this.appointments.decline({ actor, code }, reason);
  }

  @Post('appointments/:code/arrive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The patient is at reception' })
  arrive(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
  ): Promise<void> {
    return this.appointments.arrive({ actor, code });
  }

  @Post('appointments/:code/complete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The visit or the call happened' })
  complete(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
  ): Promise<void> {
    return this.appointments.finish({ actor, code }, 'completed');
  }

  @Post('appointments/:code/no-show')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The patient did not come or did not answer' })
  noShow(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
  ): Promise<void> {
    return this.appointments.finish({ actor, code }, 'no_show');
  }
}
