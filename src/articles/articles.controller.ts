import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import {
  ArticleDeskService,
  type ArticleFile,
  type ArticleRow,
} from './article-desk.service.js';
import {
  addArticleSchema,
  publishArticleSchema,
  saveArticleSchema,
  type AddArticle,
  type PublishArticle,
  type SaveArticle,
} from './articles.schemas.js';
import {
  ArticlesService,
  type ArticleCard,
  type ArticleResponse,
} from './articles.service.js';

const languageSchema = z.enum(['ar', 'en']).default('ar');
type Language = z.infer<typeof languageSchema>;
const Slug = () => Param('slug', { schema: slugSchema });

/** The medical library, as patients read it. */
@Controller('articles')
export class ArticlesController {
  constructor(private readonly articles: ArticlesService) {}

  @Get()
  @ApiOperation({ summary: 'Every article a doctor approved' })
  list(
    @Query('language', { schema: languageSchema }) language: Language,
  ): Promise<ArticleCard[]> {
    return this.articles.listPublished(language);
  }

  @Get(':slug')
  @ApiOperation({ summary: 'One article' })
  get(
    @Slug() slug: string,
    @Query('language', { schema: languageSchema }) language: Language,
  ): Promise<ArticleResponse> {
    return this.articles.getPublished(slug, language);
  }
}

/** Writing and publishing. */
@Controller('admin/articles')
@UseGuards(SessionGuard, RolesGuard)
@Roles('catalogue', 'admin')
export class ArticleDeskController {
  constructor(
    private readonly articles: ArticlesService,
    private readonly desk: ArticleDeskService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Drafts and published articles' })
  list(): Promise<ArticleRow[]> {
    return this.desk.list();
  }

  @Get(':slug')
  @ApiOperation({ summary: 'The draft, and what it still needs' })
  get(@Slug() slug: string): Promise<ArticleFile> {
    return this.desk.get(slug);
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Start an article' })
  async add(
    @CurrentUser() { _id }: UserDocument,
    @Body({ schema: addArticleSchema }) body: AddArticle,
  ): Promise<void> {
    await this.articles.add(body);
    await this.audit.record(_id, 'article_changed', body.slug);
  }

  @Put(':slug')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Save the draft. Patients keep the approved text' })
  async save(
    @CurrentUser() { _id }: UserDocument,
    @Slug() slug: string,
    @Body({ schema: saveArticleSchema }) body: SaveArticle,
  ): Promise<void> {
    await this.articles.saveDraft(slug, body);
    await this.audit.record(_id, 'article_changed', slug);
  }

  @Post(':slug/publish')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Publish the draft that a doctor approved' })
  async publish(
    @CurrentUser() { _id }: UserDocument,
    @Slug() slug: string,
    @Body({ schema: publishArticleSchema }) body: PublishArticle,
  ): Promise<void> {
    await this.articles.publish(_id, slug, body);
    await this.audit.record(_id, 'article_published', slug);
  }

  @Post(':slug/unpublish')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Hide it from patients, and keep the draft' })
  async unpublish(
    @CurrentUser() { _id }: UserDocument,
    @Slug() slug: string,
  ): Promise<void> {
    await this.articles.unpublish(slug);
    await this.audit.record(_id, 'article_hidden', slug);
  }

  @Delete(':slug')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an article that is not published' })
  async remove(
    @CurrentUser() { _id }: UserDocument,
    @Slug() slug: string,
  ): Promise<void> {
    await this.articles.remove(slug);
    await this.audit.record(_id, 'article_deleted', slug);
  }
}
