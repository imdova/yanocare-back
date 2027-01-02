import { Controller, Get } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiOperation } from '@nestjs/swagger';
import type { Connection } from 'mongoose';
import { Practice } from '../doctors/practice.schema.js';
import { Branch } from '../providers/branch.schema.js';
import { eachInsurerOnce } from './insurer-names.js';

export interface InsurersResponse {
  /** At least one doctor accepts them. */
  doctors: string[];
  /** At least one open branch accepts them. */
  places: string[];
}

/** Filters offer these names, and forms suggest them so that one is used. */
@Controller('insurers')
export class InsurersController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Get()
  @ApiOperation({ summary: 'Insurance companies that are accepted somewhere' })
  async list(): Promise<InsurersResponse> {
    const [doctors, places] = await Promise.all([
      this.connection
        .model<Practice>(Practice.name)
        .distinct('insurers', { active: true }),
      this.connection
        .model<Branch>(Branch.name)
        .distinct('insurers', { verified: true }),
    ]);
    return { doctors: inOrder(doctors), places: inOrder(places) };
  }
}

const inOrder = (names: string[]) =>
  eachInsurerOnce(names).sort((a, b) => a.localeCompare(b, 'ar'));
