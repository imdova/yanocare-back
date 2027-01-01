import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { AuditLog, type AuditAction } from './audit-log.schema.js';

@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog.name) private readonly logs: Model<AuditLog>,
  ) {}

  async record(
    actorUserId: Types.ObjectId,
    action: AuditAction,
    entity: string,
  ): Promise<void> {
    await this.logs.create({ actorUserId, action, entity, at: new Date() });
  }
}
