import type { UserRole } from './user.schema.js';

export type StaffRole = Exclude<UserRole, 'patient'>;

/** Roles of people at a lab, scan centre, clinic or pharmacy. */
export const placeRoles = ['provider', 'place_manager'] as const;
export const isPlaceRole = (role: UserRole) =>
  placeRoles.some((placeRole) => placeRole === role);

/** Roles of our own team. */
export const teamRoles = [
  'operations',
  'finance',
  'catalogue',
  'admin',
] as const satisfies StaffRole[];
export type TeamRole = (typeof teamRoles)[number];
export const isTeamRole = (role: UserRole): role is TeamRole =>
  teamRoles.some((teamRole) => teamRole === role);
