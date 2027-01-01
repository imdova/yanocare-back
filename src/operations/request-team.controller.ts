import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import { referenceSchema } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import {
  addNoteSchema,
  changeDueSchema,
  closeRequestSchema,
  handOverSchema,
  type AddNote,
  type ChangeDue,
  type CloseRequest,
  type HandOver,
} from './operations.schemas.js';
import { RequestTeamService } from './request-team.service.js';

/** How colleagues share the work on requests. */
@Controller('ops')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class RequestTeamController {
  constructor(
    private readonly team: RequestTeamService,
    private readonly users: UsersService,
  ) {}

  @Get('team')
  @ApiOperation({ summary: 'Colleagues who can follow a request' })
  list(): Promise<{ id: string; name: string }[]> {
    return this.users.followers();
  }

  @Post('requests/:reference/take')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Follow a request that nobody follows' })
  take(
    @CurrentUser() { _id }: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
  ): Promise<void> {
    return this.team.take(_id, reference);
  }

  @Put('requests/:reference/owner')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Hand a request to a colleague' })
  handOver(
    @CurrentUser() { _id }: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: handOverSchema }) input: HandOver,
  ): Promise<void> {
    return this.team.handOver(_id, reference, input);
  }

  @Put('requests/:reference/due')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Another deadline for the current step' })
  changeDue(
    @CurrentUser() { _id }: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: changeDueSchema }) input: ChangeDue,
  ): Promise<void> {
    return this.team.changeDue(_id, reference, input);
  }

  @Post('requests/:reference/notes')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'A note for colleagues' })
  addNote(
    @CurrentUser() { _id }: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: addNoteSchema }) { text }: AddNote,
  ): Promise<void> {
    return this.team.addNote(_id, reference, text);
  }

  @Post('requests/:reference/close')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Close a request and cancel its open visits' })
  close(
    @CurrentUser() { _id }: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: closeRequestSchema }) input: CloseRequest,
  ): Promise<void> {
    return this.team.close(_id, reference, input);
  }
}
