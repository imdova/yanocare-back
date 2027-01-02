import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Types } from 'mongoose';
import { UsersService } from '../auth/users.service.js';
import type { ReviewOutcome } from '../bookings/booking.schema.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { PersonalData } from '../personal-data/personal-data.js';
import { VisitBoardService } from '../visit-board/visit-board.service.js';
import { placeOpinions, type PlaceOpinion } from './place-opinions.js';
import { ReviewsRepository, type ReviewRow } from './reviews.repository.js';
import type {
  FollowReview,
  ListReviews,
  ReviewKind,
} from './reviews.schemas.js';

export const reviewsPerPage = 30;

export interface ReviewResponse {
  code: string;
  kind: ReviewKind;
  /** The id of a branch, or the slug of a doctor. */
  place: string;
  name: LocalizedText;
  branch: LocalizedText | null;
  rating: number;
  comment: string;
  at: string;
  slotAt: string;
  priceMatched: boolean | null;
  /** What the last call ended with. */
  lastOutcome: ReviewOutcome | null;
}

export interface ReviewList {
  counts: { weak: number; all: number };
  total: number;
  pages: number;
  reviews: ReviewResponse[];
}

export interface ReviewDetails extends ReviewResponse {
  patient: { name: string; mobile: string };
  /** Calls the place. */
  phone: string | null;
  /** Newest first. */
  followUps: {
    outcome: ReviewOutcome;
    note: string | null;
    name: string | null;
    at: string;
  }[];
}

/** What patients thought, and the calls about it. Nobody can change a rating. */
@Injectable()
export class ReviewsService implements OnModuleInit {
  constructor(
    private readonly reviews: ReviewsRepository,
    private readonly visits: VisitBoardService,
    private readonly users: UsersService,
    private readonly personalData: PersonalData,
  ) {}

  onModuleInit(): void {
    this.personalData.add({
      name: 'reviews',
      // Each review is already in the copy, beside its visit.
      export: () => Promise.resolve(undefined),
      erase: (userId) => this.reviews.eraseWords(userId),
    });
  }

  async list(filters: ListReviews): Promise<ReviewList> {
    const [counts, { total, rows }] = await Promise.all([
      this.reviews.count(),
      this.reviews.list(
        filters,
        (filters.page - 1) * reviewsPerPage,
        reviewsPerPage,
      ),
    ]);
    return {
      counts,
      total,
      pages: Math.max(1, Math.ceil(total / reviewsPerPage)),
      reviews: rows.map(toResponse),
    };
  }

  async places(): Promise<PlaceOpinion[]> {
    return placeOpinions(await this.reviews.opinions());
  }

  async get(code: string): Promise<ReviewDetails> {
    const row = await this.reviews.find(code);
    if (!row) throw new ApiException('not_found');
    const { patient, phone } = await this.visits.get(code);
    const calls = row.review.followUps ?? [];
    const actors = await this.users.actorsOf(
      calls.map(({ actorUserId }) => actorUserId),
    );
    return {
      ...toResponse(row),
      patient,
      phone,
      followUps: calls
        .map(({ outcome, note, actorUserId, at }) => ({
          outcome,
          note: note ?? null,
          name: actors(actorUserId).name,
          at: at.toISOString(),
        }))
        .reverse(),
    };
  }

  async follow(
    actorUserId: Types.ObjectId,
    code: string,
    call: FollowReview,
  ): Promise<void> {
    const found = await this.reviews.addFollowUp(code, {
      ...call,
      actorUserId,
      at: new Date(),
    });
    if (!found) throw new ApiException('not_found');
  }
}

function toResponse({
  review,
  slotAt,
  priceMatched,
  ...row
}: ReviewRow): ReviewResponse {
  return {
    ...row,
    rating: review.rating,
    comment: review.comment,
    at: review.at.toISOString(),
    slotAt: slotAt.toISOString(),
    priceMatched: priceMatched ?? null,
    lastOutcome: review.followUps?.at(-1)?.outcome ?? null,
  };
}
