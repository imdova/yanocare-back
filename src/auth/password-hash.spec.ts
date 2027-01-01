import { hashPassword, isPassword } from './password-hash.js';

describe('password hash', () => {
  it('accepts the same password only, and never stores it twice alike', async () => {
    const stored = await hashPassword('a long test phrase');
    expect(await isPassword('a long test phrase', stored)).toBe(true);
    expect(await isPassword('a long test phrasE', stored)).toBe(false);
    expect(await hashPassword('a long test phrase')).not.toBe(stored);
  });
});
