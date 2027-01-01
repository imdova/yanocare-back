import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { StaffPasswordService } from '../auth/staff-password.service.js';
import { UsersService } from '../auth/users.service.js';
import { mobileSchema } from '../shared/mobile.schema.js';

/**
 * Makes an administrator: npm run admin:add -- 01012345678
 * Run it again when the only administrator forgets the password.
 */
const mobile = mobileSchema.parse(process.argv[2]);
const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error'],
});
await app.get(UsersService, { strict: false }).setRole(mobile, 'admin');
await app.get(StaffPasswordService, { strict: false }).reset(mobile);
await app.close();
console.log('Done. This number can now sign in at /staff');
