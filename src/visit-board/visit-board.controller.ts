import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import {
  boardViewSchema,
  visitCodeSchema,
  type BoardView,
} from './visit-board.schemas.js';
import {
  VisitBoardService,
  type Board,
  type VisitDetails,
} from './visit-board.service.js';

/** Changes go through `/staff/bookings` and `/clinic/appointments`. */
@Controller('ops/visits')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class VisitBoardController {
  constructor(private readonly board: VisitBoardService) {}

  @Get()
  @ApiOperation({ summary: 'Visits to labs, scan centres and doctors' })
  list(
    @Query('view', { schema: boardViewSchema }) view: BoardView,
  ): Promise<Board> {
    return this.board.list(view);
  }

  @Get(':code')
  @ApiOperation({
    summary: 'One visit, its patient and everything that happened',
  })
  get(
    @Param('code', { schema: visitCodeSchema }) code: string,
  ): Promise<VisitDetails> {
    return this.board.get(code);
  }
}
