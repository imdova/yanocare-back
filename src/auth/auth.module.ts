import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmailModule } from '../email/email.module.js';
import { SmsModule } from '../sms/sms.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { Session, SessionSchema } from './session.schema.js';
import { SessionGuard } from './session.guard.js';
import { SessionsService } from './sessions.service.js';
import { SignInCode, SignInCodeSchema } from './sign-in-code.schema.js';
import { SignInCodeService } from './sign-in-code.service.js';
import { PatientGuard } from './patient.guard.js';
import { PlacePeopleService } from './place-people.service.js';
import { StaffAccountsService } from './staff-accounts.service.js';
import { StaffAuthController } from './staff-auth.controller.js';
import { StaffDevicesService } from './staff-devices.service.js';
import { StaffMailer } from './staff-mailer.service.js';
import { StaffSignInService } from './staff-sign-in.service.js';
import { TeamAccountsService } from './team-accounts.service.js';
import { User, UserSchema } from './user.schema.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [
    SmsModule,
    EmailModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Session.name, schema: SessionSchema },
      { name: SignInCode.name, schema: SignInCodeSchema },
    ]),
  ],
  controllers: [AuthController, StaffAuthController],
  providers: [
    StaffAccountsService,
    StaffSignInService,
    StaffDevicesService,
    StaffMailer,
    PlacePeopleService,
    TeamAccountsService,
    PatientGuard,
    UsersService,
    AuthService,
    SignInCodeService,
    SessionsService,
    SessionGuard,
  ],
  exports: [
    StaffMailer,
    StaffAccountsService,
    PlacePeopleService,
    TeamAccountsService,
    PatientGuard,
    UsersService,
    SessionsService,
    SessionGuard,
  ],
})
export class AuthModule {}
