import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import {
  auditGroups,
  AuditLog,
  type AuditAction,
  type AuditGroup,
} from './audit-log.schema.js';

export type AuditEntry = Pick<
  AuditLog,
  'actorUserId' | 'action' | 'entity' | 'at'
>;

@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog.name) private readonly logs: Model<AuditLog>,
  ) {}

  /** The latest entries, or the latest about these records. */
  async list(...entities: string[]): Promise<AuditEntry[]> {
    const rows = await this.logs
      .find(entities.length > 0 ? { entity: { $in: entities } } : {})
      .sort({ at: -1 })
      .limit(200);
    return rows.map(({ actorUserId, action, entity, at }) => ({
      actorUserId,
      action,
      entity,
      at,
    }));
  }

  /** One page of the whole log, the latest first. */
  page(
    { group, by, before }: { group?: AuditGroup; by?: string; before?: string },
    size: number,
  ): Promise<AuditEntry[]> {
    return this.logs
      .find({
        ...(group && { action: { $in: [...auditGroups[group]] } }),
        ...(by && { actorUserId: new Types.ObjectId(by) }),
        ...(before && { at: { $lt: new Date(before) } }),
      })
      .sort({ at: -1 })
      .limit(size)
      .lean();
  }

  /** Everyone who is in the log. */
  actors(): Promise<Types.ObjectId[]> {
    return this.logs.distinct('actorUserId').exec();
  }

  async record(
    actorUserId: Types.ObjectId,
    action: AuditAction,
    entity: string,
  ): Promise<void> {
    await this.logs.create({ actorUserId, action, entity, at: new Date() });
  }
}
