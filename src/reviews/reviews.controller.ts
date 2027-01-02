import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { visitCodeSchema } from '../visit-board/visit-board.schemas.js';
import type { PlaceOpinion } from './place-opinions.js';
import {
  followReviewSchema,
  listReviewsSchema,
  type FollowReview,
  type ListReviews,
} from './reviews.schemas.js';
import {
  ReviewsService,
  type ReviewDetails,
  type ReviewList,
} from './reviews.service.js';

/** There is no route that changes, hides or deletes a rating. */
@Controller('ops/reviews')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @ApiOperation({ summary: 'Reviews of completed visits' })
  list(
    @Query({ schema: listReviewsSchema }) filters: ListReviews,
  ): Promise<ReviewList> {
    return this.reviews.list(filters);
  }

  @Get('places')
  @ApiOperation({ summary: 'What patients think of each place and doctor' })
  places(): Promise<PlaceOpinion[]> {
    return this.reviews.places();
  }

  @Get(':code')
  @ApiOperation({ summary: 'One review, its patient and the calls about it' })
  get(
    @Param('code', { schema: visitCodeSchema }) code: string,
  ): Promise<ReviewDetails> {
    return this.reviews.get(code);
  }

  @Post(':code/follow-ups')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Write down what a call ended with' })
  follow(
    @CurrentUser() { _id }: UserDocument,
    @Param('code', { schema: visitCodeSchema }) code: string,
    @Body({ schema: followReviewSchema }) call: FollowReview,
  ): Promise<void> {
    return this.reviews.follow(_id, code, call);
  }
}
