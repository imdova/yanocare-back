import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Types, type Connection } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import type { AuditAction, AuditGroup } from '../audit/audit-log.schema.js';
import { AuditService, type AuditEntry } from '../audit/audit.service.js';
import { UsersService, type Actor } from '../auth/users.service.js';
import { Campaign } from '../campaigns/campaign.schema.js';
import { CareServicesService } from '../care-services/care-services.service.js';
import { CatalogueItem } from '../catalogue/catalogue-item.schema.js';
import { Doctor } from '../doctors/doctor.schema.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { Attachment } from '../lab-scan-requests/attachment.schema.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { Branch } from '../providers/branch.schema.js';
import { Provider } from '../providers/provider.schema.js';

const pageSize = 50;

export interface TrailEntry extends Actor {
  action: AuditAction;
  at: string;
  /** The place, doctor, request or person it was about. Never a patient. */
  about: LocalizedText | null;
  /** What it became, such as a state of a service or "closed". */
  to: string | null;
}

export interface Trail {
  entries: TrailEntry[];
  hasMore: boolean;
  /** Our own team, for the filter. */
  people: { id: string; name: string }[];
}

type Names = Map<string, LocalizedText>;

const same = (text: string): LocalizedText => ({ ar: text, en: text });
const named = ({ nameAr, nameEn }: { nameAr: string; nameEn: string }) => ({
  ar: nameAr,
  en: nameEn,
});

/** The log in words, for administrators. Patients stay without a name. */
@Injectable()
export class AuditTrailService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly services: CareServicesService,
    private readonly areas: AreasService,
  ) {}

  async page(filters: {
    group?: AuditGroup;
    by?: string;
    before?: string;
  }): Promise<Trail> {
    const [found, everyone] = await Promise.all([
      this.audit.page(filters, pageSize + 1),
      this.audit.actors(),
    ]);
    const entries = found.slice(0, pageSize);
    const [actors, names] = await Promise.all([
      this.users.actorsOf(everyone),
      this.namesOf(entries),
    ]);
    return {
      entries: entries.map(({ action, entity, at, actorUserId }) => ({
        action,
        at: at.toISOString(),
        ...actors(actorUserId),
        ...describe(action, entity, names),
      })),
      hasMore: found.length > pageSize,
      people: everyone
        .map((id) => ({ id: id.toString(), ...actors(id) }))
        .flatMap(({ id, by, name }) =>
          by === 'team' && name ? [{ id, name }] : [],
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  /** The names behind the ids and codes of these entries. */
  private async namesOf(entries: AuditEntry[]): Promise<Names> {
    const words = entries.flatMap(({ entity }) => entity.split(' '));
    const ids = words
      .filter((word) => Types.ObjectId.isValid(word) && word.length === 24)
      .map((word) => new Types.ObjectId(word));
    const ofIds = { _id: { $in: ids } };
    const model = <T>(entity: new () => T) =>
      this.connection.model<T>(entity.name);

    const [branches, campaigns, doctors, items, files, services, areas] =
      await Promise.all([
        model(Branch).find(ofIds).lean(),
        model(Campaign).find(ofIds).lean(),
        model(Doctor)
          .find({ $or: [ofIds, { slug: { $in: words } }] })
          .lean(),
        model(CatalogueItem)
          .find({ slug: { $in: words } })
          .lean(),
        model(Attachment).find(ofIds).lean(),
        this.services.listSettings(),
        this.areas.listAll(),
      ]);
    const [providers, requests] = await Promise.all([
      model(Provider)
        .find({
          _id: { $in: [...ids, ...branches.map((row) => row.providerId)] },
        })
        .lean(),
      model(LabScanRequest)
        .find({ _id: { $in: files.map(({ requestId }) => requestId) } })
        .select('reference')
        .lean(),
    ]);

    const names: Names = new Map();
    for (const item of items) names.set(item.slug, named(item));
    for (const row of [...services, ...areas]) names.set(row.slug, row.name);
    for (const doctor of doctors) {
      names.set(doctor.slug, named(doctor));
      names.set(doctor._id.toString(), named(doctor));
    }
    for (const { _id, name } of campaigns) {
      names.set(_id.toString(), same(name));
    }
    for (const provider of providers) {
      names.set(provider._id.toString(), named(provider));
    }
    for (const branch of branches) {
      const place = names.get(branch.providerId.toString());
      names.set(branch._id.toString(), join(place, named(branch)));
    }
    const references = new Map(
      requests.map(({ _id, reference }) => [_id.toString(), reference]),
    );
    for (const { _id, requestId } of files) {
      const reference = references.get(requestId.toString());
      if (reference) names.set(_id.toString(), same(reference));
    }
    return names;
  }
}

const join = (
  first: LocalizedText | undefined,
  second: LocalizedText,
): LocalizedText =>
  first
    ? { ar: `${first.ar} · ${second.ar}`, en: `${first.en} · ${second.en}` }
    : second;

/** Entries about a patient only say that it happened. */
function describe(
  action: AuditAction,
  entity: string,
  names: Names,
): Pick<TrailEntry, 'about' | 'to'> {
  switch (action) {
    case 'patient_searched':
    case 'patient_file_opened':
    case 'account_deleted':
    case 'interests_exported':
      return { about: null, to: null };
    case 'rules_changed':
    case 'safety_changed':
      return { about: null, to: entity };
    case 'service_changed': {
      const [service, area, state] = entity.split(' ');
      const name = names.get(service) ?? same(service);
      const where = names.get(area);
      return { about: where ? join(name, where) : name, to: state };
    }
    case 'staff_added':
    case 'staff_reopened':
    case 'role_changed': {
      const [email, role] = entity.split(' ');
      return { about: same(email), to: role };
    }
    case 'area_changed': {
      const [area, state] = entity.split(' ');
      return { about: names.get(area) ?? same(area), to: state };
    }
    default:
      // A reference or a work email says enough. An id alone does not.
      return {
        about:
          names.get(entity) ??
          (Types.ObjectId.isValid(entity) ? null : same(entity)),
        to: null,
      };
  }
}
