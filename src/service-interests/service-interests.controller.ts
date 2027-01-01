import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  createServiceInterestSchema,
  type CreateServiceInterest,
} from './service-interests.schemas.js';
import { ServiceInterestsService } from './service-interests.service.js';

@Controller('service-interests')
export class ServiceInterestsController {
  constructor(private readonly interests: ServiceInterestsService) {}

  /** Answers the same way for a new and a repeated request, so it reveals nothing about a number. */
  @Post()
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Tell me when this service opens in my area' })
  create(
    @Body({ schema: createServiceInterestSchema }) body: CreateServiceInterest,
  ): Promise<void> {
    return this.interests.register(body);
  }
}
