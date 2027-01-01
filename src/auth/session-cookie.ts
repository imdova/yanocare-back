import type { CookieOptions, Request, Response } from 'express';
import { deviceLifetime } from './staff-devices.service.js';
import type { NewSession } from './sessions.service.js';

const name = 'yc_session';
const deviceName = 'yc_device';

/** SameSite=Lax keeps other websites from using the session to send requests. */
const options: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/api',
};

const readCookie = (request: Request, cookie: string): string | undefined => {
  const value: unknown = (request.cookies as Record<string, unknown>)[cookie];
  return typeof value === 'string' ? value : undefined;
};

export const sessionCookie = {
  read: (request: Request) => readCookie(request, name),
  write(response: Response, { token, lifetime }: NewSession): void {
    response.cookie(name, token, { ...options, maxAge: lifetime });
  },
  clear(response: Response): void {
    response.clearCookie(name, options);
  },
};

/** Stays after signing out, so a known device needs the password only. */
export const deviceCookie = {
  read: (request: Request) => readCookie(request, deviceName),
  write(response: Response, device: string): void {
    response.cookie(deviceName, device, { ...options, maxAge: deviceLifetime });
  },
};
