import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  deadlineKinds,
  limitsFrom,
  unitOf,
  type DeadlineKind,
  type Limits,
} from './deadlines.js';
import { TeamRules, type DayOff } from './team-rules.schema.js';
import type { SaveHours } from './team-rules.schemas.js';
import { deadlineOf, type WorkingTime } from './working-time.js';

/** When something becomes late for the team. */
export type Deadline = (kind: DeadlineKind, since: Date) => Date;

export interface TeamRulesResponse {
  hours: WorkingTime['hours'];
  daysOff: DayOff[];
  limits: { kind: DeadlineKind; unit: 'hours' | 'days'; amount: number }[];
}

/** When the team works, and how long it may take. */
@Injectable()
export class TeamRulesService {
  constructor(
    @InjectModel(TeamRules.name) private readonly rules: Model<TeamRules>,
  ) {}

  async get(): Promise<TeamRulesResponse> {
    const { hours, daysOff, limits } = await this.read();
    return {
      hours,
      daysOff,
      limits: deadlineKinds.map((kind) => ({
        kind,
        unit: unitOf(kind),
        amount: limits[kind],
      })),
    };
  }

  /** Reads the rules once, for a whole list. */
  async deadlines(): Promise<Deadline> {
    const { hours, daysOff, limits } = await this.read();
    const time = { hours, daysOff: daysOff.map(({ date }) => date) };
    return (kind, since) => deadlineOf(kind, since, limits, time);
  }

  saveHours(hours: SaveHours): Promise<void> {
    return this.save(hours);
  }

  saveLimits(limits: Limits): Promise<void> {
    return this.save({ limits });
  }

  private async save(changes: Partial<TeamRules>): Promise<void> {
    await this.rules.updateOne(
      { key: 'team' },
      { $set: changes },
      { upsert: true, runValidators: true },
    );
  }

  private async read(): Promise<
    Pick<TeamRules, 'daysOff'> & { hours: WorkingTime['hours']; limits: Limits }
  > {
    const rules = await this.rules.findOne({ key: 'team' }).lean();
    return {
      hours: (rules?.hours ?? []).map(({ day, from, to }) => ({
        day,
        from,
        to,
      })),
      daysOff: (rules?.daysOff ?? []).map(({ date, name }) => ({ date, name })),
      limits: limitsFrom(rules?.limits ?? {}),
    };
  }
}
