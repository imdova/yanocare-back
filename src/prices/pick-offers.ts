/** One branch that can do every item of its kind. */
export interface Candidate {
  branchId: string;
  total: number;
  slotAt: number;
  distanceKm: number;
}

const best = {
  nearest: (a: Candidate, b: Candidate) => a.distanceKm - b.distanceKm,
  cheapest: (a: Candidate, b: Candidate) => a.total - b.total,
  earliest: (a: Candidate, b: Candidate) => a.slotAt - b.slotAt,
};

/**
 * The nearest, cheapest and earliest way to do everything, without repeats.
 * `groups` holds the candidates for each kind of place the request needs.
 */
export function pickOffers(groups: Candidate[][]): Candidate[][] {
  if (groups.length === 0 || groups.some((group) => group.length === 0)) {
    return [];
  }
  const offers = Object.values(best).map((compare) =>
    groups.map(
      (group) =>
        group.toSorted(
          (a, b) =>
            compare(a, b) || a.total - b.total || a.distanceKm - b.distanceKm,
        )[0],
    ),
  );
  const key = (offer: Candidate[]) => offer.map((c) => c.branchId).join();
  return [...new Map(offers.map((offer) => [key(offer), offer])).values()];
}
