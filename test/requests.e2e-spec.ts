import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { SignInCode } from '../src/auth/sign-in-code.schema.js';
import { AreaServiceState } from '../src/care-services/area-service-state.schema.js';
import { Area } from '../src/areas/area.schema.js';
import { CareService } from '../src/care-services/care-service.schema.js';
import { Attachment } from '../src/lab-scan-requests/attachment.schema.js';
import { Consent } from '../src/lab-scan-requests/consent.schema.js';
import { LabScanRequest } from '../src/lab-scan-requests/lab-scan-request.schema.js';
import { StatusEvent } from '../src/lab-scan-requests/status-event.schema.js';
import { startTestApp, type TestApp } from './test-app.js';

const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

describe('Sign-in, search and requests (e2e)', () => {
  let test: TestApp;
  let nextNumber = 10_000_000;

  const newMobile = () => `+2010${nextNumber++}`;
  const sendCode = (mobile: string) =>
    test.http().post('/api/v1/auth/code').send({ mobile });
  const verify = (mobile: string, code: string) =>
    test.http().post('/api/v1/auth/verify').send({ mobile, code });

  async function signIn(mobile = newMobile()): Promise<string> {
    await sendCode(mobile).expect(204);
    const response = await verify(mobile, test.sms.codeFor(mobile)).expect(204);
    return response.headers['set-cookie'][0];
  }

  const form = (changes: object = {}) => ({
    submissionId: randomUUID(),
    items: [
      { slug: 'cbc' },
      { slug: 'vitamin-d' },
      { slug: 'knee-mri', side: 'right' },
    ],
    area: 'maadi',
    patient: { relation: 'self', name: 'مريض تجريبي' },
    healthConsent: true,
    termsConsent: true,
    ...changes,
  });

  function submit(cookie: string, body: object, photos: Buffer[] = []) {
    const call = test
      .http()
      .post('/api/v1/requests')
      .set('Cookie', cookie)
      .field('request', JSON.stringify(body));
    photos.forEach((content, i) => call.attach('photos', content, `${i}.jpg`));
    return call;
  }

  beforeAll(async () => {
    test = await startTestApp('requests');
  });
  afterAll(() => test.close());

  describe('sign-in', () => {
    it('signs in with a code, then out again', async () => {
      const mobile = newMobile();
      const cookie = await signIn(mobile);
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);
      const me = await test
        .http()
        .get('/api/v1/auth/me')
        .set('Cookie', cookie)
        .expect(200);
      expect(me.body).toEqual({ mobile, roles: ['patient'] });

      await test
        .http()
        .post('/api/v1/auth/sign-out')
        .set('Cookie', cookie)
        .expect(204);
      await test
        .http()
        .get('/api/v1/auth/me')
        .set('Cookie', cookie)
        .expect(401);
    });

    it('accepts each code once', async () => {
      const mobile = newMobile();
      await signIn(mobile);
      const { body } = await verify(mobile, test.sms.codeFor(mobile)).expect(
        400,
      );
      expect(body.error.code).toBe('code_expired');
    });

    it('creates one session when the same code arrives twice at once', async () => {
      const mobile = newMobile();
      await sendCode(mobile).expect(204);
      const code = test.sms.codeFor(mobile);
      const results = await Promise.all([
        verify(mobile, code),
        verify(mobile, code),
      ]);
      expect(results.map((r) => r.status).sort((x, y) => x - y)).toEqual([
        204, 400,
      ]);
    });

    it('stops accepting a code after five wrong tries', async () => {
      const mobile = newMobile();
      await sendCode(mobile).expect(204);
      const code = test.sms.codeFor(mobile);
      const wrong = code === '000000' ? '000001' : '000000';
      for (let i = 0; i < 5; i++) {
        const { body } = await verify(mobile, wrong).expect(400);
        expect(body.error.code).toBe('code_invalid');
      }
      const { body } = await verify(mobile, code).expect(400);
      expect(body.error.code).toBe('code_expired');
    });

    it('waits a minute between codes and sends at most five an hour', async () => {
      const mobile = newMobile();
      const codes = test.model(SignInCode);
      for (let i = 0; i < 5; i++) {
        await sendCode(mobile).expect(204);
        const { body } = await sendCode(mobile).expect(429);
        expect(body.error.code).toBe('code_sent_recently');
        await codes.updateOne({ mobile }, { sentAt: new Date(0) });
      }
      await sendCode(mobile).expect(429);
      await codes.updateOne({ mobile }, { windowStartedAt: new Date(0) });
      await sendCode(mobile).expect(204);
    });
  });

  describe('search', () => {
    it.each([
      ['CBC', 'cbc'],
      ['صورة دم', 'cbc'],
      ['صوره الدم'.replace('ال', ''), 'cbc'],
      ['vit d', 'vitamin-d'],
      ['ركبة رنين', 'knee-mri'],
      ['وظائف الكبد'.replace('ال', ''), 'liver-function'],
    ])('finds "%s"', async (q, slug) => {
      const { body } = await test
        .http()
        .get('/api/v1/catalogue/search')
        .query({ q })
        .expect(200);
      expect(body[0].slug).toBe(slug);
    });

    it('treats pattern characters as text and returns nothing for an unknown name', async () => {
      for (const q of ['.*', 'zzzz', '(((']) {
        const { body } = await test
          .http()
          .get('/api/v1/catalogue/search')
          .query({ q })
          .expect(200);
        expect(body).toEqual([]);
      }
    });
  });

  describe('requests', () => {
    it('holds tests, a scan and the prescription in one request', async () => {
      const cookie = await signIn();
      const { body } = await submit(cookie, form(), [photo, photo]).expect(201);
      expect(body).toMatchObject({
        reference: expect.stringMatching(/^YC-\d{6}$/),
        status: 'submitted',
        attachmentCount: 2,
      });
      expect(body.items.map((i: { slug: string }) => i.slug)).toEqual([
        'cbc',
        'vitamin-d',
        'knee-mri',
      ]);

      const saved = await test
        .model(LabScanRequest)
        .findOne({ reference: body.reference })
        .orFail();
      const requestId = saved._id;
      expect(await test.model(Attachment).countDocuments({ requestId })).toBe(
        2,
      );
      expect(await test.model(StatusEvent).countDocuments({ requestId })).toBe(
        1,
      );
      const consents = await test.model(Consent).find({ requestId }).lean();
      expect(consents.map((c) => c.purpose).sort()).toEqual([
        'health_data',
        'terms',
      ]);
    });

    it('accepts a photo alone', async () => {
      await submit(await signIn(), form({ items: [] }), [photo]).expect(201);
    });

    it('creates one request when the same form is sent twice, even at once', async () => {
      const cookie = await signIn();
      const body = form();
      const [a, b] = await Promise.all([
        submit(cookie, body, [photo]),
        submit(cookie, body, [photo]),
      ]);
      const again = await submit(cookie, body, [photo]).expect(201);
      expect([a.status, b.status]).toEqual([201, 201]);
      expect(a.body.reference).toBe(b.body.reference);
      expect(again.body.reference).toBe(a.body.reference);
      const list = await test
        .http()
        .get('/api/v1/requests')
        .set('Cookie', cookie)
        .expect(200);
      expect(list.body).toHaveLength(1);
    });

    it('never shows a request to another person', async () => {
      const { body } = await submit(await signIn(), form()).expect(201);
      const path = `/api/v1/requests/${body.reference}`;
      const other = await test
        .http()
        .get(path)
        .set('Cookie', await signIn())
        .expect(404);
      expect(other.body.error.code).toBe('request_not_found');
      await test.http().get(path).expect(401);
    });

    it.each([
      ['nothing asked for', { items: [] }, 'request_empty'],
      [
        'a scan without a side',
        { items: [{ slug: 'knee-mri' }] },
        'side_required',
      ],
      ['an unknown item', { items: [{ slug: 'nope' }] }, 'item_not_found'],
      ['no health consent', { healthConsent: false }, 'validation_failed'],
      ['a past day', { preferredDate: '2020-01-01' }, 'validation_failed'],
    ])('refuses %s', async (_, changes, code) => {
      const { body } = await submit(await signIn(), form(changes));
      expect(body.error.code).toBe(code);
    });

    it('refuses a file that only pretends to be a photo, and keeps nothing', async () => {
      const before = await readdir(test.filesDir);
      const { body } = await submit(await signIn(), form(), [
        photo,
        Buffer.from('<script>'),
      ]).expect(400);
      expect(body.error.code).toBe('file_invalid');
      expect(await readdir(test.filesDir)).toEqual(before);
    });

    it('refuses a file over 10 MB', async () => {
      const big = Buffer.concat([photo, Buffer.alloc(10 * 1024 * 1024)]);
      const { body } = await submit(await signIn(), form(), [big]).expect(413);
      expect(body.error.code).toBe('file_too_large');
    });

    it('refuses an area where the service is not open', async () => {
      const service = await test
        .model(CareService)
        .findOne({ slug: 'scans' })
        .orFail();
      const area = await test.model(Area).findOne({ slug: 'helwan' }).orFail();
      await test.model(AreaServiceState).create({
        serviceId: service._id,
        areaId: area._id,
        state: 'listed',
      });
      const cookie = await signIn();
      const { body } = await submit(cookie, form({ area: 'helwan' })).expect(
        409,
      );
      expect(body.error.code).toBe('service_not_open');
      await submit(
        cookie,
        form({ area: 'helwan', items: [{ slug: 'cbc' }] }),
      ).expect(201);
    });
  });
});
