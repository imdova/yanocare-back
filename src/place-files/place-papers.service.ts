import { Injectable } from '@nestjs/common';
import { ApiException } from '../infrastructure/http/api-error.js';
import { PrivateUploads } from '../lab-scan-requests/private-uploads.js';
import type { PaperKind } from '../providers/provider.schema.js';
import { ProvidersService } from '../providers/providers.service.js';

const maxName = 120;

/** Licences, tax cards and contracts. They are encrypted like prescriptions. */
@Injectable()
export class PlacePapersService {
  constructor(
    private readonly providers: ProvidersService,
    private readonly uploads: PrivateUploads,
  ) {}

  /** The one before it is removed once the new one is saved. */
  async save(
    placeId: string,
    kind: PaperKind,
    file: { buffer: Buffer; originalname: string },
  ): Promise<void> {
    const provider = await this.providers.require(placeId);
    const earlier = provider.papers.filter((paper) => paper.kind === kind);
    await this.uploads.keepFor([file.buffer], async ([stored]) => {
      provider.set({
        papers: [
          ...provider.papers.filter((paper) => paper.kind !== kind),
          {
            ...stored,
            kind,
            name: readName(file.originalname),
            addedAt: new Date(),
          },
        ],
      });
      await provider.save();
    });
    await this.uploads.remove(earlier);
  }

  async open(
    placeId: string,
    kind: PaperKind,
  ): Promise<{ content: Buffer; type: string }> {
    const provider = await this.providers.require(placeId);
    const paper = provider.papers.find((one) => one.kind === kind);
    if (!paper) throw new ApiException('not_found');
    return { content: await this.uploads.read(paper), type: paper.type };
  }
}

/** Browsers send the name as UTF-8, and the form parser reads it as Latin-1. */
function readName(original: string): string {
  const name = Buffer.from(original, 'latin1').toString('utf8').trim();
  return name.slice(-maxName) || 'file';
}
