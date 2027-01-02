import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** What people looked for and did not find. Holds nothing about who. */
@Schema({ collection: 'emptySearches' })
export class EmptySearch {
  @Prop({ type: String, required: true, unique: true })
  text: string;

  @Prop({ type: Number, required: true, default: 0 })
  count: number;

  @Prop({ type: Date, required: true })
  lastAt: Date;

  /** Someone decided that these words are not about a test or a scan. */
  @Prop({ type: Boolean })
  ignored?: boolean;
}

export const EmptySearchSchema = SchemaFactory.createForClass(EmptySearch);
EmptySearchSchema.index({ count: -1 });
