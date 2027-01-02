import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import {
  CatalogueItem,
  CatalogueItemSchema,
} from '../catalogue/catalogue-item.schema.js';
import { Doctor, DoctorSchema } from '../doctors/doctor.schema.js';
import { DoctorsModule } from '../doctors/doctors.module.js';
import { ArticleDeskService } from './article-desk.service.js';
import { Article, ArticleSchema } from './article.schema.js';
import {
  ArticleDeskController,
  ArticlesController,
} from './articles.controller.js';
import { ArticlesService } from './articles.service.js';

@Module({
  imports: [
    AuditModule,
    AuthModule,
    DoctorsModule,
    MongooseModule.forFeature([
      { name: Article.name, schema: ArticleSchema },
      { name: Doctor.name, schema: DoctorSchema },
      { name: CatalogueItem.name, schema: CatalogueItemSchema },
    ]),
  ],
  controllers: [ArticlesController, ArticleDeskController],
  providers: [ArticlesService, ArticleDeskService],
})
export class ArticlesModule {}
