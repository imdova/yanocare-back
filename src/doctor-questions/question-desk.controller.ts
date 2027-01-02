import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  answerQuestionSchema,
  closeQuestionSchema,
  questionTurnSchema,
  sendQuestionSchema,
  type AnswerQuestion,
  type CloseQuestion,
  type QuestionTurn,
  type SendQuestion,
} from './doctor-questions.schemas.js';
import { DoctorQuestionsService } from './doctor-questions.service.js';
import {
  QuestionDeskService,
  type QuestionFile,
} from './question-desk.service.js';

const Id = () => Param('id', { schema: objectIdSchema });

/** Our team takes each question to a verified doctor. It never sees who asked. */
@Controller('ops/doctor-questions')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class QuestionDeskController {
  constructor(
    private readonly desk: QuestionDeskService,
    private readonly questions: DoctorQuestionsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Questions by whose turn it is' })
  list(
    @Query('turn', { schema: questionTurnSchema }) turn: QuestionTurn,
  ): ReturnType<QuestionDeskService['list']> {
    return this.desk.list(turn);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Everything about one question, but who asked' })
  get(@Id() id: string): Promise<QuestionFile> {
    return this.desk.get(id);
  }

  @Post(':id/send')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'A doctor has the question now' })
  send(
    @CurrentUser() { _id }: UserDocument,
    @Id() id: string,
    @Body({ schema: sendQuestionSchema }) { doctor }: SendQuestion,
  ): Promise<void> {
    return this.questions.send(_id, id, doctor);
  }

  @Post(':id/answer')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Save a verified doctor’s answer' })
  answer(
    @CurrentUser() { _id }: UserDocument,
    @Id() id: string,
    @Body({ schema: answerQuestionSchema }) input: AnswerQuestion,
  ): Promise<void> {
    return this.questions.answer(_id, id, input);
  }

  @Post(':id/unpublish')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Only the patient who asked reads it from now on' })
  unpublish(
    @CurrentUser() { _id }: UserDocument,
    @Id() id: string,
  ): Promise<void> {
    return this.questions.unpublish(_id, id);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Close it with no answer, and why' })
  close(
    @CurrentUser() { _id }: UserDocument,
    @Id() id: string,
    @Body({ schema: closeQuestionSchema }) { reason }: CloseQuestion,
  ): Promise<void> {
    return this.questions.close(_id, id, reason);
  }
}
