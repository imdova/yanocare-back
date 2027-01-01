import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { StaffHomeController } from './staff-home.controller.js';
import { StaffHomeService } from './staff-home.service.js';

/** Counts what the other areas keep. It owns no data and changes nothing. */
@Module({
  imports: [AuthModule],
  controllers: [StaffHomeController],
  providers: [StaffHomeService],
})
export class StaffHomeModule {}
