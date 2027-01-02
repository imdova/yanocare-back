import { TeamRulesModule } from '../team-rules/team-rules.module.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { VisitBoardController } from './visit-board.controller.js';
import { VisitBoardService } from './visit-board.service.js';

/** Bookings and appointments side by side. It owns no data. */
@Module({
  imports: [TeamRulesModule, AuthModule, LabScanRequestsModule],
  controllers: [VisitBoardController],
  providers: [VisitBoardService],
  exports: [VisitBoardService],
})
export class VisitBoardModule {}
