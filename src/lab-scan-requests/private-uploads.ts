import { Injectable } from '@nestjs/common';
import { PrivateFiles } from '../infrastructure/files/private-files.js';
import type {
  NewStoredFile,
  StoredFile,
} from '../infrastructure/files/stored-file.js';
import { readPrescriptionFiles } from './prescription-file.js';

/** Checks, encrypts and removes the photos patients send with a request. */
@Injectable()
export class PrivateUploads {
  constructor(private readonly files: PrivateFiles) {}

  /** If `work` fails, no file is left behind without an owner. */
  async keepFor<T>(
    photos: Buffer[],
    work: (files: NewStoredFile[]) => Promise<T>,
  ): Promise<T> {
    const saved: NewStoredFile[] = [];
    try {
      for (const { content, type } of readPrescriptionFiles(photos)) {
        const fileKey = await this.files.save(content);
        saved.push({ fileKey, type, size: content.length });
      }
      return await work(saved);
    } catch (error) {
      await this.remove(saved);
      throw error;
    }
  }

  read({ fileKey }: Pick<StoredFile, 'fileKey'>): Promise<Buffer> {
    return this.files.read(fileKey);
  }

  async remove(files: Pick<StoredFile, 'fileKey'>[]): Promise<void> {
    await Promise.all(files.map(({ fileKey }) => this.files.remove(fileKey)));
  }
}
