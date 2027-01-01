import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify<string, Buffer, number, Buffer>(scrypt);
const keyLength = 64;

/** Returns "salt.key", both in base64. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password.normalize('NFKC'), salt, keyLength);
  return `${salt.toString('base64')}.${key.toString('base64')}`;
}

export async function isPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const [salt, key] = stored
    .split('.')
    .map((part) => Buffer.from(part, 'base64'));
  const given = await derive(password.normalize('NFKC'), salt, keyLength);
  return timingSafeEqual(given, key);
}
