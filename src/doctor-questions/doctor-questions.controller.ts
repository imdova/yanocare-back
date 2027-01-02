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
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { PatientGuard } from '../auth/patient.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  askQuestionSchema,
  searchAnswersSchema,
  type AskQuestion,
  type SearchAnswers,
} from './doctor-questions.schemas.js';
import {
  DoctorQuestionsService,
  type AnswerResponse,
  type QuestionResponse,
} from './doctor-questions.service.js';

@Controller('doctor-answers')
export class DoctorAnswersController {
  constructor(private readonly questions: DoctorQuestionsService) {}

  @Get()
  @ApiOperation({ summary: 'Search the answers everyone can read' })
  search(
    @Query({ schema: searchAnswersSchema }) search: SearchAnswers,
  ): Promise<AnswerResponse[]> {
    return this.questions.search(search);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One public answer' })
  get(
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<AnswerResponse> {
    return this.questions.getPublic(id);
  }
}

@Controller('doctor-questions')
@UseGuards(PatientGuard)
export class DoctorQuestionsController {
  constructor(private readonly questions: DoctorQuestionsService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Ask a doctor' })
  ask(
    @CurrentUser() user: UserDocument,
    @Body({ schema: askQuestionSchema }) input: AskQuestion,
  ): Promise<void> {
    return this.questions.ask(user._id, input);
  }

  @Get()
  @ApiOperation({ summary: 'My questions with their answers' })
  list(@CurrentUser() user: UserDocument): Promise<QuestionResponse[]> {
    return this.questions.listForPatient(user._id);
  }
}
