import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { CatalogueItem } from '../catalogue/catalogue-item.schema.js';
import { Doctor } from '../doctors/doctor.schema.js';
import { DoctorsService } from '../doctors/doctors.service.js';
import { specialties, type SpecialtySlug } from '../doctors/specialties.js';
import { isDuplicateKey } from '../infrastructure/database/is-duplicate-key.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { gapsIn, readingMinutes } from './article-state.js';
import {
  Article,
  type ArticleContent,
  type ArticleDocument,
  type ArticleText,
} from './article.schema.js';
import type {
  AddArticle,
  PublishArticle,
  SaveArticle,
} from './articles.schemas.js';

interface Person {
  slug: string;
  name: LocalizedText;
  specialty: LocalizedText;
}

export interface ArticleCard {
  slug: string;
  specialty: { slug: SpecialtySlug; name: LocalizedText };
  title: string;
  summary: string;
  minutes: number;
  /** The doctor who approved the text. */
  reviewer: Person | null;
  /** YYYY-MM-DD */
  reviewedOn: string;
  /** False when only Arabic is ready. */
  hasEnglish: boolean;
}

export interface ArticleResponse extends ArticleCard {
  language: 'ar' | 'en';
  sections: ArticleText['sections'];
  writer: { name: string; job: string };
  sources: { title: string; url: string | null }[];
  items: { slug: string; kind: string; name: LocalizedText }[];
}

type Language = 'ar' | 'en';

@Injectable()
export class ArticlesService {
  constructor(
    @InjectModel(Article.name) private readonly articles: Model<Article>,
    @InjectModel(Doctor.name) private readonly doctorRows: Model<Doctor>,
    @InjectModel(CatalogueItem.name)
    private readonly catalogue: Model<CatalogueItem>,
    private readonly doctors: DoctorsService,
  ) {}

  /** What patients can read in one language, the newest review first. */
  async listPublished(language: Language): Promise<ArticleCard[]> {
    const rows = await this.articles
      .find({
        published: { $exists: true },
        ...(language === 'en' && {
          'published.content.en': { $exists: true },
        }),
      })
      .sort({ 'published.reviewedOn': -1, _id: -1 })
      .exec();
    const people = await this.reviewers(rows);
    return rows.map((row) => toCard(row, language, people));
  }

  /** An article without an English text is simply not there in English. */
  async getPublished(
    slug: string,
    language: Language,
  ): Promise<ArticleResponse> {
    const row = await this.articles.findOne({ slug });
    const content = row?.published?.content;
    const text = content?.[language];
    if (!row || !content || !text) throw new ApiException('article_not_found');
    const [people, items] = await Promise.all([
      this.reviewers([row]),
      this.itemsOf(content.items),
    ]);
    return {
      ...toCard(row, language, people),
      language,
      sections: text.sections.map(({ heading, text }) => ({ heading, text })),
      writer: { name: content.writerName, job: content.writerJob },
      sources: content.sources.map(({ title, url }) => ({
        title,
        url: url ?? null,
      })),
      items,
    };
  }

  listAll(): Promise<ArticleDocument[]> {
    return this.articles.find().sort({ updatedAt: -1 }).exec();
  }

  async require(slug: string): Promise<ArticleDocument> {
    const row = await this.articles.findOne({ slug });
    if (!row) throw new ApiException('article_not_found');
    return row;
  }

  async add({ slug, article }: AddArticle): Promise<void> {
    const draft = await this.toContent(article);
    try {
      await this.articles.create({ slug, draft, savedAt: new Date() });
    } catch (error) {
      if (isDuplicateKey(error)) throw new ApiException('article_exists');
      throw error;
    }
  }

  /** Patients keep reading the approved text. */
  async saveDraft(slug: string, article: SaveArticle): Promise<void> {
    const row = await this.require(slug);
    row.draft = await this.toContent(article);
    row.savedAt = new Date();
    await row.save();
  }

  async publish(
    userId: Types.ObjectId,
    slug: string,
    { reviewer, reviewedOn, savedAt }: PublishArticle,
  ): Promise<void> {
    const row = await this.require(slug);
    if (row.savedAt.toISOString() !== savedAt) {
      throw new ApiException('article_changed');
    }
    if (gapsIn(row.draft).length > 0) throw new ApiException('article_unready');
    const doctor = await this.doctors.requireDoctor(reviewer);
    if (!doctor.verified) throw new ApiException('doctor_not_found');
    // The same filter again, so a draft saved meanwhile is never published.
    const { matchedCount } = await this.articles.updateOne(
      { _id: row._id, savedAt: row.savedAt },
      {
        published: {
          content: row.draft,
          reviewerId: doctor._id,
          reviewedOn,
          publishedByUserId: userId,
          at: new Date(),
        },
      },
      { runValidators: true },
    );
    if (matchedCount === 0) throw new ApiException('article_changed');
  }

  /** The draft stays with the team. */
  async unpublish(slug: string): Promise<void> {
    const row = await this.require(slug);
    row.published = undefined;
    await row.save();
  }

  /** Only what patients never read, or no longer read. */
  async remove(slug: string): Promise<void> {
    const row = await this.require(slug);
    if (row.published) throw new ApiException('article_changed');
    await row.deleteOne();
  }

  /** By id. A doctor who left keeps the name on what they approved. */
  async reviewers(
    rows: Pick<Article, 'published'>[],
  ): Promise<Map<string, Person>> {
    const ids = rows.flatMap(({ published }) => published?.reviewerId ?? []);
    const doctors = await this.doctorRows.find({ _id: { $in: ids } });
    return new Map(
      doctors.map((doctor) => [
        doctor._id.toString(),
        {
          slug: doctor.slug,
          name: { ar: doctor.nameAr, en: doctor.nameEn },
          specialty: specialties[doctor.specialty].name,
        },
      ]),
    );
  }

  private async itemsOf(slugs: string[]): Promise<ArticleResponse['items']> {
    const items = await this.catalogue.find({
      slug: { $in: slugs },
      active: true,
    });
    return items.map(({ slug, kind, nameAr, nameEn }) => ({
      slug,
      kind,
      name: { ar: nameAr, en: nameEn },
    }));
  }

  private async toContent(article: SaveArticle): Promise<ArticleContent> {
    const items = [...new Set(article.items)];
    const known = await this.catalogue.countDocuments({
      slug: { $in: items },
    });
    if (known !== items.length) throw new ApiException('item_not_found');
    return {
      ...article,
      items,
      en: article.en ?? undefined,
      sources: article.sources.map(({ title, url }) => ({
        title,
        url: url ?? undefined,
      })),
    };
  }
}

function toCard(
  { slug, published }: Pick<Article, 'slug' | 'published'>,
  language: Language,
  people: Map<string, Person>,
): ArticleCard {
  const { content, reviewerId, reviewedOn } = published!;
  const text = content[language]!;
  return {
    slug,
    specialty: {
      slug: content.specialty,
      name: specialties[content.specialty].name,
    },
    title: text.title,
    summary: text.summary,
    minutes: readingMinutes(text),
    reviewer: people.get(reviewerId.toString()) ?? null,
    reviewedOn,
    hasEnglish: Boolean(content.en),
  };
}
