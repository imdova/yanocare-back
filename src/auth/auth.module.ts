import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SmsModule } from '../sms/sms.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { Session, SessionSchema } from './session.schema.js';
import { SessionGuard } from './session.guard.js';
import { SessionsService } from './sessions.service.js';
import { SignInCode, SignInCodeSchema } from './sign-in-code.schema.js';
import { SignInCodeService } from './sign-in-code.service.js';
import { StaffPasswordService } from './staff-password.service.js';
import { User, UserSchema } from './user.schema.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [
    SmsModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Session.name, schema: SessionSchema },
      { name: SignInCode.name, schema: SignInCodeSchema },
    ]),
  ],
  controllers: [AuthController],
  providers: [
    StaffPasswordService,
    UsersService,
    AuthService,
    SignInCodeService,
    SessionsService,
    SessionGuard,
  ],
  exports: [StaffPasswordService, UsersService, SessionsService, SessionGuard],
})
export class AuthModule {}
