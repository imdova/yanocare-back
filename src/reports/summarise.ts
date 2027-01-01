/** What is known about one request, whatever its status is now. */
export interface RequestFacts {
  area: string;
  sentAt: number;
  offeredAt?: number;
  /** At least one offer had a price for every item. */
  isCovered: boolean;
  isConfirmed: boolean;
  isCompleted: boolean;
  /** One answer for each visit the patient told us about. */
  priceAnswers: boolean[];
}

export interface Summary {
  requests: number;
  offered: number;
  covered: number;
  confirmed: number;
  completed: number;
  priceAnswers: number;
  priceMatched: number;
  /** Half of the patients got their offers within this many minutes. */
  typicalMinutes: number | null;
}

export function summarise(facts: RequestFacts[]): Summary {
  const count = (test: (fact: RequestFacts) => boolean) =>
    facts.filter(test).length;
  const answers = facts.flatMap(({ priceAnswers }) => priceAnswers);
  const waits = facts
    .flatMap(({ sentAt, offeredAt }) => (offeredAt ? [offeredAt - sentAt] : []))
    .sort((a, b) => a - b);
  return {
    requests: facts.length,
    offered: waits.length,
    covered: count((fact) => fact.isCovered),
    confirmed: count((fact) => fact.isConfirmed),
    completed: count((fact) => fact.isCompleted),
    priceAnswers: answers.length,
    priceMatched: answers.filter(Boolean).length,
    typicalMinutes:
      waits.length > 0
        ? Math.round(waits[Math.floor((waits.length - 1) / 2)] / 60_000)
        : null,
  };
}
