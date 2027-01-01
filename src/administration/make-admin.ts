import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { UsersService } from '../auth/users.service.js';
import { mobileSchema } from '../shared/mobile.schema.js';

/** Makes the first administrator: npm run admin:add -- 01012345678 */
const mobile = mobileSchema.parse(process.argv[2]);
const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error'],
});
await app.get(UsersService, { strict: false }).setRole(mobile, 'admin');
await app.close();
console.log('Done. This number can now sign in at /staff');
