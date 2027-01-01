import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { PersonalData } from '../personal-data/personal-data.js';
import { FileView } from './file-view.schema.js';
import type { OpenFile } from './patient-files.schemas.js';

/** One reason is enough for this long, then it is asked for again. */
export const openFor = 30 * 60_000;

/** Nobody opens a patient's file without saying why. */
@Injectable()
export class FileViewsService implements OnModuleInit {
  constructor(
    @InjectModel(FileView.name) private readonly views: Model<FileView>,
    private readonly audit: AuditService,
    private readonly personalData: PersonalData,
  ) {}

  onModuleInit(): void {
    this.personalData.add({
      name: 'openedBy',
      export: async (patientUserId) =>
        (await this.of(patientUserId)).map(({ reason, at }) => ({
          reason,
          at,
        })),
      erase: async (patientUserId) => {
        await this.views.updateMany({ patientUserId }, { $unset: { text: 1 } });
      },
    });
  }

  async record(
    actorUserId: Types.ObjectId,
    patientUserId: Types.ObjectId,
    why: OpenFile,
  ): Promise<void> {
    await this.views.create({
      actorUserId,
      patientUserId,
      ...why,
      at: new Date(),
    });
    await this.audit.record(
      actorUserId,
      'patient_file_opened',
      patientUserId.toString(),
    );
  }

  /** The reason this person gave, while it still counts. */
  async requireOpen(
    actorUserId: Types.ObjectId,
    patientUserId: Types.ObjectId,
  ): Promise<FileView> {
    const view = await this.views
      .findOne({
        actorUserId,
        patientUserId,
        at: { $gt: new Date(Date.now() - openFor) },
      })
      .sort({ at: -1 })
      .lean();
    if (!view) throw new ApiException('reason_needed');
    return view;
  }

  /** Newest first. */
  of(patientUserId: Types.ObjectId): Promise<FileView[]> {
    return this.views
      .find({ patientUserId })
      .sort({ at: -1 })
      .limit(100)
      .lean();
  }

  /** The last files this person opened, each one once. */
  async recentBy(
    actorUserId: Types.ObjectId,
    count: number,
  ): Promise<FileView[]> {
    const rows = await this.views
      .find({ actorUserId })
      .sort({ at: -1 })
      .limit(100)
      .lean();
    const seen = new Set<string>();
    return rows
      .filter(({ patientUserId }) => {
        const id = patientUserId.toString();
        return !seen.has(id) && seen.add(id);
      })
      .slice(0, count);
  }
}
