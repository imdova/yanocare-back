/**
 * How a service behaves in one area.
 *
 * hidden   - appears nowhere
 * internal - staff preview only
 * listed   - visible, and its page takes a request because no provider is ready yet
 * pilot    - bookable in chosen areas
 * live     - bookable
 */
export const serviceStates = [
  'hidden',
  'internal',
  'listed',
  'pilot',
  'live',
] as const;
export type ServiceState = (typeof serviceStates)[number];

/** The booking engine that runs a service. */
export const serviceEngines = [
  'compare',
  'appointment',
  'delivery',
  'quote',
  'content',
] as const;
export type ServiceEngine = (typeof serviceEngines)[number];

export function isPublic(state: ServiceState): boolean {
  return state === 'listed' || isBookable(state);
}

export function isBookable(state: ServiceState): boolean {
  return state === 'pilot' || state === 'live';
}
