import { Controller, Get } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { AreasService, type AreaResponse } from './areas.service.js';

@Controller('areas')
export class AreasController {
  constructor(private readonly areas: AreasService) {}

  @Get()
  @ApiOperation({ summary: 'Areas a patient can choose' })
  list(): Promise<AreaResponse[]> {
    return this.areas.list();
  }
}
