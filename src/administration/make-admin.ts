import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { StaffAccountsService } from '../auth/staff-accounts.service.js';
import { StaffMailer } from '../auth/staff-mailer.service.js';
import { emailSchema } from '../shared/email.schema.js';

/**
 * Makes an administrator: npm run admin:add -- name@example.com
 * Run it again when the only administrator forgets the password.
 */
const email = emailSchema.parse(process.argv[2]);
const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error'],
});
const token = await app
  .get(StaffAccountsService, { strict: false })
  .save({ email, role: 'admin', branchIds: [], workScreen: '/staff' });
const link = app.get(StaffMailer, { strict: false }).linkOf(token);
await app.close();
console.log('Set the password with this private link, within 7 days:');
console.log(link);
