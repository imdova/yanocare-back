import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiException } from '../infrastructure/http/api-error.js';
import { sessionCookie } from './session-cookie.js';
import type { SessionDocument } from './session.schema.js';
import { SessionsService } from './sessions.service.js';
import type { UserDocument } from './user.schema.js';

export interface SignedInRequest extends Request {
  user: UserDocument;
  session: SessionDocument;
}

/** Lets only signed-in people through, and gives the handler their account. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const token = sessionCookie.read(request);
    const found = token && (await this.sessions.find(token));
    if (!found) throw new ApiException('sign_in_required');
    Object.assign(request, found);
    return true;
  }
}
