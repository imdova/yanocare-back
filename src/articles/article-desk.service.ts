import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Doctor } from '../doctors/doctor.schema.js';
import { specialties } from '../doctors/specialties.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  gapsIn,
  stateOf,
  type ArticleGap,
  type ArticleState,
} from './article-state.js';
import type { ArticleDocument } from './article.schema.js';
import { ArticlesService } from './articles.service.js';
import type { SaveArticle } from './articles.schemas.js';

export interface ArticleRow {
  slug: string;
  title: string;
  specialty: LocalizedText;
  state: ArticleState;
  savedAt: string;
  reviewer: LocalizedText | null;
  reviewedOn: string | null;
  hasEnglish: boolean;
}

export interface ArticleFile extends ArticleRow {
  draft: SaveArticle;
  gaps: ArticleGap[];
  /** Who may review it, with the same specialty first. */
  doctors: { slug: string; name: LocalizedText; specialty: LocalizedText }[];
}

/** What the team sees while writing. */
@Injectable()
export class ArticleDeskService {
  constructor(
    private readonly articles: ArticlesService,
    @InjectModel(Doctor.name) private readonly doctors: Model<Doctor>,
  ) {}

  async list(): Promise<ArticleRow[]> {
    const rows = await this.articles.listAll();
    const people = await this.articles.reviewers(rows);
    return rows.map((row) => toRow(row, people));
  }

  async get(slug: string): Promise<ArticleFile> {
    const row = await this.articles.require(slug);
    const [people, doctors] = await Promise.all([
      this.articles.reviewers([row]),
      this.doctors.find({ verified: true }).sort({ nameAr: 1 }).exec(),
    ]);
    const { draft } = row;
    const text = ({ title, summary, sections }: typeof draft.ar) => ({
      title,
      summary,
      sections: sections.map(({ heading, text }) => ({ heading, text })),
    });
    const isSame = (doctor: Doctor) => doctor.specialty === draft.specialty;
    return {
      ...toRow(row, people),
      draft: {
        specialty: draft.specialty,
        ar: text(draft.ar),
        en: draft.en ? text(draft.en) : null,
        writerName: draft.writerName,
        writerJob: draft.writerJob,
        sources: draft.sources.map(({ title, url }) => ({
          title,
          url: url ?? null,
        })),
        items: draft.items,
      },
      gaps: gapsIn(draft),
      doctors: doctors
        .sort((a, b) => Number(isSame(b)) - Number(isSame(a)))
        .map((doctor) => ({
          slug: doctor.slug,
          name: { ar: doctor.nameAr, en: doctor.nameEn },
          specialty: specialties[doctor.specialty].name,
        })),
    };
  }
}

function toRow(
  row: ArticleDocument,
  people: Awaited<ReturnType<ArticlesService['reviewers']>>,
): ArticleRow {
  const { slug, draft, savedAt, published } = row;
  return {
    slug,
    title: draft.ar.title,
    specialty: specialties[draft.specialty].name,
    state: stateOf(row),
    savedAt: savedAt.toISOString(),
    reviewer: published
      ? (people.get(published.reviewerId.toString())?.name ?? null)
      : null,
    reviewedOn: published?.reviewedOn ?? null,
    hasEnglish: Boolean(draft.en),
  };
}
