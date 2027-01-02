import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { Connection, Model } from 'mongoose';
import { Area } from '../areas/area.schema.js';
import { UsersService } from '../auth/users.service.js';
import { CareService } from '../care-services/care-service.schema.js';
import { CatalogueItem } from '../catalogue/catalogue-item.schema.js';
import { SafetyQuestionSet } from '../safety-questions/safety-question-set.schema.js';
import { areasData } from './areas.data.js';
import { catalogueData } from './catalogue.data.js';
import { careServicesData } from './care-services.data.js';
import { safetyQuestionsData } from './safety-questions.data.js';

/**
 * Creates indexes and the reference data the platform needs. Safe to run again:
 * names and order follow the code, while the catalogue and states set by staff stay.
 */
@Injectable()
export class SeedService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Area.name) private readonly areas: Model<Area>,
    @InjectModel(CareService.name)
    private readonly services: Model<CareService>,
    @InjectModel(CatalogueItem.name)
    private readonly catalogue: Model<CatalogueItem>,
    @InjectModel(SafetyQuestionSet.name)
    private readonly safety: Model<SafetyQuestionSet>,
    private readonly users: UsersService,
  ) {}

  async run(): Promise<void> {
    await this.connection.syncIndexes();
    await this.users.retireMobileStaff();
    await this.areas.bulkWrite(
      areasData.map(({ slug, ...area }, order) => ({
        updateOne: {
          filter: { slug },
          update: { $set: { ...area, order }, $setOnInsert: { active: true } },
          upsert: true,
        },
      })),
    );
    await this.services.bulkWrite(
      careServicesData.map(({ slug, defaultState, ...service }, order) => ({
        updateOne: {
          filter: { slug },
          update: {
            $set: { ...service, order },
            $setOnInsert: { defaultState },
          },
          upsert: true,
        },
      })),
    );
    await this.catalogue.bulkWrite(
      catalogueData.map(({ slug, ...item }) => ({
        updateOne: {
          filter: { slug },
          // Staff edit the catalogue, so only new items come from the code.
          update: { $setOnInsert: { ...item, active: true } },
          upsert: true,
        },
      })),
    );
    if (!(await this.safety.exists({}))) {
      await this.safety.create({
        version: 1,
        questions: safetyQuestionsData.map(([group, textAr, textEn]) => ({
          id: randomUUID(),
          group,
          textAr,
          textEn,
        })),
      });
    }
  }
}
