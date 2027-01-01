import type { CookieOptions, Request, Response } from 'express';
import type { NewSession } from './sessions.service.js';

const name = 'yc_session';

/** SameSite=Lax keeps other websites from using the session to send requests. */
const options: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/api',
};

export const sessionCookie = {
  read(request: Request): string | undefined {
    const value: unknown = (request.cookies as Record<string, unknown>)[name];
    return typeof value === 'string' ? value : undefined;
  },
  write(response: Response, { token, lifetime }: NewSession): void {
    response.cookie(name, token, { ...options, maxAge: lifetime });
  },
  clear(response: Response): void {
    response.clearCookie(name, options);
  },
};
