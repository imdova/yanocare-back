import {
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { SignedInRequest } from './session.guard.js';
import type { UserRole } from './user.schema.js';

const rolesKey = 'roles';

/**
 * Any one of these roles is enough, together with the staff password.
 * Use it with `SessionGuard, RolesGuard`.
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(rolesKey, roles);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const allowed = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      rolesKey,
      [context.getHandler(), context.getClass()],
    );
    const { user, session } = context
      .switchToHttp()
      .getRequest<SignedInRequest>();
    // A route that names no role stays closed.
    if (!allowed?.some((role) => user.roles.includes(role))) {
      throw new ApiException('not_allowed');
    }
    if (!session.staffUntil || session.staffUntil <= new Date()) {
      throw new ApiException('password_needed');
    }
    return true;
  }
}
