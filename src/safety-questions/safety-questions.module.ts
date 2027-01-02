import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import {
  SafetyQuestionSet,
  SafetyQuestionSetSchema,
} from './safety-question-set.schema.js';
import { SafetyQuestionsController } from './safety-questions.controller.js';
import { SafetyQuestionsService } from './safety-questions.service.js';

@Module({
  imports: [
    AuditModule,
    AuthModule,
    MongooseModule.forFeature([
      { name: SafetyQuestionSet.name, schema: SafetyQuestionSetSchema },
    ]),
  ],
  controllers: [SafetyQuestionsController],
  providers: [SafetyQuestionsService],
  exports: [SafetyQuestionsService],
})
export class SafetyQuestionsModule {}
