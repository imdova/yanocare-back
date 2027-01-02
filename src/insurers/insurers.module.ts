import { Module } from '@nestjs/common';
import { InsurersController } from './insurers.controller.js';

@Module({ controllers: [InsurersController] })
export class InsurersModule {}
