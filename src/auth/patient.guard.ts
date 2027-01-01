import { Injectable, type ExecutionContext } from '@nestjs/common';
import { ApiException } from '../infrastructure/http/api-error.js';
import { SessionGuard, type SignedInRequest } from './session.guard.js';

/** For a patient's own pages. A work account has no requests or records. */
@Injectable()
export class PatientGuard extends SessionGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const { user } = context.switchToHttp().getRequest<SignedInRequest>();
    if (!user.roles.includes('patient')) {
      throw new ApiException('sign_in_required');
    }
    return true;
  }
}
