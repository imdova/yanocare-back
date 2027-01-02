/** From here down someone calls the patient. */
export const weakRating = 2;

/** The same for a booking and for an appointment. */
export const weakReview = {
  'review.rating': { $lte: weakRating },
  'review.solvedAt': null,
};
