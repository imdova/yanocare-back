import type { UserRole } from '../auth/user.schema.js';
import type { ProviderType } from './provider.schema.js';

/** Where each kind of place answers its requests. */
const receptionScreens: Record<ProviderType, string> = {
  lab: '/lab',
  scan_centre: '/lab',
  clinic: '/clinic',
  pharmacy: '/pharmacy',
};

/** What a manager is asked for first. */
const managerScreens: Record<ProviderType, string> = {
  lab: '/place/prices',
  scan_centre: '/place/prices',
  clinic: '/place/doctors',
  pharmacy: '/place/team',
};

/** The screen that opens after someone at a place sets a password. */
export const screenOf = (type: ProviderType, role: UserRole) =>
  (role === 'place_manager' ? managerScreens : receptionScreens)[type];
