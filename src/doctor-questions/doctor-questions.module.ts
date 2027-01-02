import { TeamRulesModule } from '../team-rules/team-rules.module.js';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { CareServicesModule } from '../care-services/care-services.module.js';
import { DoctorsModule } from '../doctors/doctors.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PersonalDataModule } from '../personal-data/personal-data.module.js';
import { DoctorAnswer, DoctorAnswerSchema } from './doctor-answer.schema.js';
import {
  DoctorQuestion,
  DoctorQuestionSchema,
} from './doctor-question.schema.js';
import {
  DoctorAnswersController,
  DoctorQuestionsController,
} from './doctor-questions.controller.js';
import { QuestionDeskController } from './question-desk.controller.js';
import { QuestionDeskService } from './question-desk.service.js';
import { DoctorQuestionsService } from './doctor-questions.service.js';

@Module({
  imports: [
    TeamRulesModule,
    AuthModule,
    CareServicesModule,
    DoctorsModule,
    LabScanRequestsModule,
    NotificationsModule,
    PersonalDataModule,
    MongooseModule.forFeature([
      { name: DoctorQuestion.name, schema: DoctorQuestionSchema },
      { name: DoctorAnswer.name, schema: DoctorAnswerSchema },
    ]),
  ],
  controllers: [
    DoctorAnswersController,
    DoctorQuestionsController,
    QuestionDeskController,
  ],
  providers: [DoctorQuestionsService, QuestionDeskService],
})
export class DoctorQuestionsModule {}
