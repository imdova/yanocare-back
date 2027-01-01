import { hasValidLicence } from '../providers/providers.service.js';
import type { Provider } from '../providers/provider.schema.js';

export type StepKey =
  'licence' | 'tax' | 'contact' | 'contract' | 'branch' | 'hours' | 'prices';

export interface PlaceStep {
  key: StepKey;
  done: boolean;
}

/** What is known about the branches of one place. */
export interface BranchFacts {
  hasHours: boolean;
  hasPrices: boolean;
}

/**
 * What a place needs before patients can book it. A clinic has the hours and
 * prices of its doctors. A pharmacy prices each order, so it has no list.
 */
export function placeSteps(
  provider: Provider,
  branches: BranchFacts[],
  rate: number | null,
  today?: string,
): PlaceStep[] {
  const has = (kind: string) =>
    provider.papers.some((paper) => paper.kind === kind);
  const every = (test: (branch: BranchFacts) => boolean) =>
    branches.length > 0 && branches.every(test);
  const steps: PlaceStep[] = [
    { key: 'licence', done: hasValidLicence(provider, today) },
    { key: 'tax', done: Boolean(provider.taxNumber) && has('tax_card') },
    { key: 'contact', done: Boolean(provider.contact) },
    {
      key: 'contract',
      done: Boolean(provider.contractFrom) && rate !== null && has('contract'),
    },
    { key: 'branch', done: branches.length > 0 },
    { key: 'hours', done: every(({ hasHours }) => hasHours) },
  ];
  if (provider.type !== 'pharmacy') {
    steps.push({ key: 'prices', done: every(({ hasPrices }) => hasPrices) });
  }
  return steps;
}
