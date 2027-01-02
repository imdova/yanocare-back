import { randomUUID } from 'node:crypto';
import type { TestApp } from './test-app.js';

export const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

export const requestForm = (changes: object = {}) => ({
  submissionId: randomUUID(),
  items: [
    { slug: 'cbc' },
    { slug: 'vitamin-d' },
    { slug: 'knee-mri', side: 'right', contrast: 'without' },
  ],
  area: 'maadi',
  patient: { relation: 'self', name: 'مريض تجريبي' },
  healthConsent: true,
  termsConsent: true,
  ...changes,
});

/** What a person can do on the website, for tests. */
export class Patients {
  private nextNumber = 10_000_000;

  constructor(private readonly test: TestApp) {}

  newMobile = () => `+2010${this.nextNumber++}`;

  sendCode = (mobile: string) =>
    this.test.http().post('/api/v1/auth/code').send({ mobile });

  verify = (mobile: string, code: string) =>
    this.test.http().post('/api/v1/auth/verify').send({ mobile, code });

  /** Returns the session cookie. */
  signIn = async (mobile = this.newMobile()): Promise<string> => {
    await this.sendCode(mobile).expect(204);
    const code = this.test.sms.codeFor(mobile);
    const response = await this.verify(mobile, code).expect(204);
    return response.headers['set-cookie'][0];
  };

  submit = (cookie: string, body: object, photos: Buffer[] = []) => {
    const call = this.test
      .http()
      .post('/api/v1/requests')
      .set('Cookie', cookie)
      .field('request', JSON.stringify(body));
    photos.forEach((content, i) => call.attach('photos', content, `${i}.jpg`));
    return call;
  };
}
