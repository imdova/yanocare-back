import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { AuditLog, type AuditAction } from './audit-log.schema.js';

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

  async record(
    actorUserId: Types.ObjectId,
    action: AuditAction,
    entity: string,
  ): Promise<void> {
    await this.logs.create({ actorUserId, action, entity, at: new Date() });
  }
}
