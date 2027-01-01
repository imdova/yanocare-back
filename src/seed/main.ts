import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SeedModule } from './seed.module.js';
import { SeedService } from './seed.service.js';

const context = await NestFactory.createApplicationContext(SeedModule);
await context.get(SeedService).run();
new Logger('Seed').log('Indexes and reference data are up to date');
await context.close();
