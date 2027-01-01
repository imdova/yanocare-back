import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';

/** One area that holds something about patients. */
export interface PersonalDataSource {
  /** The heading in the patient's own copy. */
  name: string;
  export(userId: Types.ObjectId): Promise<unknown>;
  /** Cancels what is open and removes what can name the patient. */
  erase(userId: Types.ObjectId): Promise<void>;
}

/** Every service that stores patient data adds itself here, so none is forgotten. */
@Injectable()
export class PersonalData {
  private readonly sources: PersonalDataSource[] = [];

  add(source: PersonalDataSource): void {
    this.sources.push(source);
  }

  async export(userId: Types.ObjectId): Promise<Record<string, unknown>> {
    const parts = await Promise.all(
      this.sources.map(
        async (source) => [source.name, await source.export(userId)] as const,
      ),
    );
    return Object.fromEntries(parts);
  }

  async erase(userId: Types.ObjectId): Promise<void> {
    for (const source of this.sources) await source.erase(userId);
  }
}
