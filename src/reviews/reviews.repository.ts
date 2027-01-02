import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection, Model, PipelineStage, Types } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import {
  Booking,
  type ReviewFollowUp,
  type VisitReview,
} from '../bookings/booking.schema.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { Opinion } from './place-opinions.js';
import type { ListReviews, ReviewKind } from './reviews.schemas.js';
import { weakReview } from './weak-review.js';

/** One review, from a booking or from an appointment with a doctor. */
export interface ReviewRow {
  code: string;
  kind: ReviewKind;
  place: string;
  name: LocalizedText;
  branch: LocalizedText | null;
  slotAt: Date;
  priceMatched?: boolean;
  review: VisitReview;
}

/** What bookings and appointments have in common. */
interface Reviewed {
  code: string;
  userId: Types.ObjectId;
  review?: VisitReview;
}

/** The visit itself did not change. */
const quietly = { timestamps: false };

const both = { $or: [{ review: { $ne: null } }, { feedback: { $ne: null } }] };
const common = {
  _id: 0,
  code: 1,
  review: 1,
  priceMatched: '$feedback.priceMatched',
};

/** Gives both kinds of visit the same shape. */
const fromBookings: PipelineStage.Project = {
  $project: {
    ...common,
    kind: {
      $cond: [{ $eq: ['$visit.providerType', 'lab'] }, 'lab', 'scan_centre'],
    },
    place: { $toString: '$visit.branchId' },
    name: { ar: '$visit.providerAr', en: '$visit.providerEn' },
    branch: { ar: '$visit.branchAr', en: '$visit.branchEn' },
    slotAt: '$visit.slotAt',
  },
};
const fromAppointments: PipelineStage.Project = {
  $project: {
    ...common,
    kind: { $literal: 'doctor' },
    place: '$doctorSlug',
    name: { ar: '$doctorAr', en: '$doctorEn' },
    branch: { $literal: null },
    slotAt: 1,
  },
};

@Injectable()
export class ReviewsRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async list(
    { view, kind, rating, place, commented }: ListReviews,
    skip: number,
    limit: number,
  ): Promise<{ total: number; rows: ReviewRow[] }> {
    const first = view === 'weak' ? weakReview : { review: { $ne: null } };
    const [found] = await this.bookings().aggregate<{
      rows: ReviewRow[];
      total: { count: number }[];
    }>([
      ...this.union(first),
      {
        $match: {
          ...(kind && { kind }),
          ...(place && { place }),
          ...(rating && { 'review.rating': rating }),
          ...(commented && { 'review.comment': { $nin: ['', null] } }),
        },
      },
      {
        $facet: {
          rows: [
            { $sort: { 'review.at': view === 'weak' ? 1 : -1, code: 1 } },
            { $skip: skip },
            { $limit: limit },
          ],
          total: [{ $count: 'count' }],
        },
      },
    ]);
    return { rows: found.rows, total: found.total[0]?.count ?? 0 };
  }

  async count(): Promise<{ weak: number; all: number }> {
    const counts = async (filter: object) => {
      const found = await Promise.all(
        this.visits().map((visits) => visits.countDocuments(filter)),
      );
      return found.reduce((sum, count) => sum + count, 0);
    };
    const [weak, all] = await Promise.all([
      counts(weakReview),
      counts({ review: { $ne: null } }),
    ]);
    return { weak, all };
  }

  /** Oldest visit first, so the newest name of a place comes last. */
  opinions(): Promise<Opinion[]> {
    return this.bookings().aggregate<Opinion>([
      ...this.union(both),
      { $sort: { slotAt: 1 } },
      {
        $project: {
          place: 1,
          kind: 1,
          name: 1,
          branch: 1,
          priceMatched: 1,
          rating: '$review.rating',
          at: '$review.at',
        },
      },
    ]);
  }

  async find(code: string): Promise<ReviewRow | null> {
    const [row] = await this.bookings().aggregate<ReviewRow>(
      this.union({ code, review: { $ne: null } }),
    );
    return row ?? null;
  }

  /** False when there is no such review. What the patient wrote never changes. */
  async addFollowUp(code: string, call: ReviewFollowUp): Promise<boolean> {
    const change = {
      $push: { 'review.followUps': call },
      ...(call.outcome === 'solved' && {
        $set: { 'review.solvedAt': call.at },
      }),
    };
    const results = await Promise.all(
      this.visits().map((visits) =>
        visits.updateOne({ code, review: { $ne: null } }, change, quietly),
      ),
    );
    return results.some(({ matchedCount }) => matchedCount > 0);
  }

  /** The number stays in the average. The words go with the account. */
  async eraseWords(userId: Types.ObjectId): Promise<void> {
    const ofUser = { userId, review: { $ne: null } };
    await Promise.all(
      this.visits().flatMap((visits) => [
        visits.updateMany(ofUser, { $set: { 'review.comment': '' } }, quietly),
        visits.updateMany(
          { ...ofUser, 'review.followUps': { $exists: true } },
          { $unset: { 'review.followUps.$[].note': 1 } },
          quietly,
        ),
      ]),
    );
  }

  private union(filter: object): PipelineStage[] {
    return [
      { $match: filter },
      fromBookings,
      {
        $unionWith: {
          coll: this.connection.model(Appointment.name).collection.name,
          pipeline: [{ $match: filter }, fromAppointments],
        },
      },
    ];
  }

  private bookings(): Model<Reviewed> {
    return this.connection.model<Reviewed>(Booking.name);
  }

  private visits(): Model<Reviewed>[] {
    return [this.bookings(), this.connection.model<Reviewed>(Appointment.name)];
  }
}
