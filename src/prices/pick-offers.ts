/** One branch that can do every item of its kind. */
export interface Candidate {
  branchId: string;
  total: number;
  slotAt: number;
  distanceKm: number;
}

/** More than this is hard to compare on a phone. */
const maxOffers = 3;

const best = {
  nearest: (a: Candidate, b: Candidate) => a.distanceKm - b.distanceKm,
  cheapest: (a: Candidate, b: Candidate) => a.total - b.total,
  earliest: (a: Candidate, b: Candidate) => a.slotAt - b.slotAt,
};

/**
 * The nearest, cheapest and earliest way to do everything, without repeats.
 * `groups` holds the candidates for each kind of place the request needs. The
 * place the patient asked for comes first, when it can do everything.
 */
export function pickOffers(
  groups: Candidate[][],
  wanted?: string,
): Candidate[][] {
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
  const isWanted = ({ branchId }: Candidate) => branchId === wanted;
  if (groups.flat().some(isWanted)) {
    offers.unshift(
      groups.map((group, index) => group.find(isWanted) ?? offers[0][index]),
    );
  }
  const key = (offer: Candidate[]) => offer.map((c) => c.branchId).join();
  const different = new Map(offers.map((offer) => [key(offer), offer]));
  return [...different.values()].slice(0, maxOffers);
}
