import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';

export type SentKind = 'tests' | 'doctor' | 'medicines' | 'quotes' | 'question';

/** Something a patient sent, after agreeing to the use of health data. */
export interface Sent {
  /** The one that the consent names. */
  id: string;
  kind: SentKind;
  /** Empty for a question, which has no number. */
  reference: string | null;
  /** Empty for a question, which names nobody. */
  patientId: string | null;
  /** Somebody still works on it. */
  isOpen: boolean;
}

/** What a service keeps behind a consent, and how the patient takes it back. */
export interface SentSource {
  list(userId: Types.ObjectId): Promise<Sent[]>;
  /** Cancels it if it is open, and removes what was told and uploaded. */
  withdraw(userId: Types.ObjectId, id: string): Promise<void>;
}

/** One area that holds something about patients. */
export interface PersonalDataSource {
  /** The heading in the patient's own copy. */
  name: string;
  export(userId: Types.ObjectId): Promise<unknown>;
  /** Cancels what is open and removes what can name the patient. */
  erase(userId: Types.ObjectId): Promise<void>;
  /** For areas where a consent comes with each thing that is sent. */
  sent?: SentSource;
}

/** Every service that stores patient data adds itself here, so none is forgotten. */
@Injectable()
export class PersonalData {
  private readonly sources: PersonalDataSource[] = [];

  add(source: PersonalDataSource): void {
    this.sources.push(source);
  }

  get sentSources(): SentSource[] {
    return this.sources.flatMap(({ sent }) => sent ?? []);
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
