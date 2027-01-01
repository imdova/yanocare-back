import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { CareServicesService } from '../care-services/care-services.service.js';
import type { CatalogueKind } from '../catalogue/catalogue-item.schema.js';
import { CatalogueService } from '../catalogue/catalogue.service.js';
import { isDuplicateKey } from '../infrastructure/database/is-duplicate-key.js';
import { PrivateFiles } from '../infrastructure/files/private-files.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LabScanRequestDocument } from './lab-scan-request.schema.js';
import { LabScanRequestsRepository } from './lab-scan-requests.repository.js';
import {
  healthConsentVersions,
  termsVersion,
  type CreateLabScanRequest,
} from './lab-scan-requests.schemas.js';
import { readPrescriptionFiles } from './prescription-file.js';

const serviceOfKind: Record<CatalogueKind, string> = {
  test: 'lab-tests',
  scan: 'scans',
};

@Injectable()
export class LabScanRequestsService {
  constructor(
    private readonly requests: LabScanRequestsRepository,
    private readonly catalogue: CatalogueService,
    private readonly services: CareServicesService,
    private readonly areas: AreasService,
    private readonly files: PrivateFiles,
  ) {}

  /** Sending the same submission again returns the first request. */
  async submit(
    userId: Types.ObjectId,
    input: CreateLabScanRequest,
    photos: Buffer[],
  ): Promise<LabScanRequestDocument> {
    const earlier = await this.requests.findBySubmission(
      userId,
      input.submissionId,
    );
    if (earlier) return earlier;

    if (input.items.length === 0 && photos.length === 0) {
      throw new ApiException('request_empty');
    }
    const files = readPrescriptionFiles(photos);
    const area = await this.areas.requireBySlug(input.area);
    const items = await this.readItems(input.items);
    await this.requireOpen(
      input.area,
      items.map((item) => item.kind),
    );

    const attachments: { fileKey: string; type: string; size: number }[] = [];
    try {
      for (const { content, type } of files) {
        const fileKey = await this.files.save(content);
        attachments.push({ fileKey, type, size: content.length });
      }
      return await this.requests.create({
        userId,
        patient: input.patient,
        attachments,
        consents: [
          {
            purpose: 'health_data',
            textVersion: healthConsentVersions[input.patient.relation],
          },
          { purpose: 'terms', textVersion: termsVersion },
        ],
        request: {
          submissionId: input.submissionId,
          areaId: area._id,
          preferredDate: input.preferredDate,
          homeCollection: input.homeCollection,
          items,
          attachmentCount: attachments.length,
          locale: input.locale,
        },
      });
    } catch (error) {
      await Promise.all(
        attachments.map(({ fileKey }) => this.files.remove(fileKey)),
      );
      if (!isDuplicateKey(error)) throw error;
      // The same form was sent twice at the same moment, and the other one won.
      const winner = await this.requests.findBySubmission(
        userId,
        input.submissionId,
      );
      if (!winner) throw error;
      return winner;
    }
  }

  list(userId: Types.ObjectId): Promise<LabScanRequestDocument[]> {
    return this.requests.listForUser(userId);
  }

  async get(
    userId: Types.ObjectId,
    reference: string,
  ): Promise<LabScanRequestDocument> {
    const request = await this.requests.findForUser(userId, reference);
    if (!request) throw new ApiException('request_not_found');
    return request;
  }

  private async readItems(chosen: CreateLabScanRequest['items']) {
    const items = await this.catalogue.requireAll(chosen.map((i) => i.slug));
    return items.map(({ slug, kind, nameAr, nameEn, needsSide }, index) => {
      const { side } = chosen[index];
      if (needsSide && !side) throw new ApiException('side_required');
      return {
        slug,
        kind,
        nameAr,
        nameEn,
        ...(needsSide ? { side } : {}),
      };
    });
  }

  /** A photo may hold both kinds, so it needs at least one of them to be open. */
  private async requireOpen(
    area: string,
    kinds: CatalogueKind[],
  ): Promise<void> {
    const isOpen = async (kind: CatalogueKind) => {
      const { bookable } = await this.services
        .getPublic(serviceOfKind[kind], area)
        .catch(() => ({ bookable: false }));
      return bookable;
    };
    const wanted = [...new Set(kinds)];
    const open =
      wanted.length > 0
        ? (await Promise.all(wanted.map(isOpen))).every(Boolean)
        : (await Promise.all([isOpen('test'), isOpen('scan')])).some(Boolean);
    if (!open) throw new ApiException('service_not_open');
  }
}
