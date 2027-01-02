import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { specialtySlugs, type SpecialtySlug } from '../doctors/specialties.js';

@Schema({ _id: false })
export class ArticleSection {
  @Prop({ type: String, required: true })
  heading: string;

  /** Plain text. An empty line starts a paragraph, and "- " a list row. */
  @Prop({ type: String, required: true })
  text: string;
}
const ArticleSectionSchema = SchemaFactory.createForClass(ArticleSection);

/** The article in one language. */
@Schema({ _id: false })
export class ArticleText {
  @Prop({ type: String, default: '' })
  title: string;

  @Prop({ type: String, default: '' })
  summary: string;

  @Prop({ type: [ArticleSectionSchema], required: true, default: [] })
  sections: ArticleSection[];
}
const ArticleTextSchema = SchemaFactory.createForClass(ArticleText);

@Schema({ _id: false })
export class ArticleSource {
  @Prop({ type: String, required: true })
  title: string;

  @Prop({ type: String })
  url?: string;
}
const ArticleSourceSchema = SchemaFactory.createForClass(ArticleSource);

/** Everything a doctor reviews. */
@Schema({ _id: false })
export class ArticleContent {
  @Prop({ type: String, required: true, enum: specialtySlugs })
  specialty: SpecialtySlug;

  @Prop({ type: ArticleTextSchema, required: true })
  ar: ArticleText;

  /** Empty until someone translates it. */
  @Prop({ type: ArticleTextSchema })
  en?: ArticleText;

  @Prop({ type: String, default: '' })
  writerName: string;

  /** Such as "pharmacist". */
  @Prop({ type: String, default: '' })
  writerJob: string;

  @Prop({ type: [ArticleSourceSchema], required: true, default: [] })
  sources: ArticleSource[];

  /** Tests and scans that the article talks about. */
  @Prop({ type: [String], required: true, default: [] })
  items: string[];
}
const ArticleContentSchema = SchemaFactory.createForClass(ArticleContent);

/** The text that patients read, as the doctor approved it. */
@Schema({ _id: false })
export class PublishedArticle {
  @Prop({ type: ArticleContentSchema, required: true })
  content: ArticleContent;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Doctor' })
  reviewerId: Types.ObjectId;

  /** YYYY-MM-DD */
  @Prop({ type: String, required: true })
  reviewedOn: string;

  @Prop({ type: Types.ObjectId, required: true })
  publishedByUserId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  at: Date;
}
const PublishedArticleSchema = SchemaFactory.createForClass(PublishedArticle);

/** A draft that the team writes, beside the last text a doctor approved. */
@Schema({ timestamps: true })
export class Article {
  @Prop({ type: String, required: true, unique: true })
  slug: string;

  @Prop({ type: ArticleContentSchema, required: true })
  draft: ArticleContent;

  /** When the draft last changed. */
  @Prop({ type: Date, required: true })
  savedAt: Date;

  @Prop({ type: PublishedArticleSchema })
  published?: PublishedArticle;
}

export type ArticleDocument = HydratedDocument<Article>;
export const ArticleSchema = SchemaFactory.createForClass(Article);
ArticleSchema.index({ 'published.content.specialty': 1 }, { sparse: true });
