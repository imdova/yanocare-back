import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  WorkingHours,
  WorkingHoursSchema,
} from '../doctors/practice.schema.js';
import type { Limits } from './deadlines.js';

@Schema({ _id: false })
export class DayOff {
  /** YYYY-MM-DD */
  @Prop({ type: String, required: true })
  date: string;

  @Prop({ type: String, required: true })
  name: string;
}
const DayOffSchema = SchemaFactory.createForClass(DayOff);

/** One record for the whole team. Without it, everything has its usual value. */
@Schema({ timestamps: true, collection: 'teamRules' })
export class TeamRules {
  @Prop({ type: String, required: true, unique: true })
  key: 'team';

  /** When the team works. Empty means all the time. */
  @Prop({ type: [WorkingHoursSchema], required: true, default: [] })
  hours: WorkingHours[];

  @Prop({ type: [DayOffSchema], required: true, default: [] })
  daysOff: DayOff[];

  /** Only what the team changed. */
  @Prop({ type: Object, required: true, default: {} })
  limits: Partial<Limits>;
}
export const TeamRulesSchema = SchemaFactory.createForClass(TeamRules);
// An empty `limits` has to be kept too.
TeamRulesSchema.set('minimize', false);
