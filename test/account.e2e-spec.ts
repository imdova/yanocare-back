import { readdir } from 'node:fs/promises';
import { SignInCode } from '../src/auth/sign-in-code.schema.js';
import { Consent } from '../src/lab-scan-requests/consent.schema.js';
import { Patient } from '../src/lab-scan-requests/patient.schema.js';
import { Clinic } from './clinic.js';
import { photo } from './patient.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Account, catalogue and settings (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let admin: string;

  beforeAll(async () => {
    test = await startTestApp('account');
    clinic = await Clinic.open(test);
    admin = (await clinic.addStaff('admin')).cookie;
  });
  afterAll(() => test.close());

  it('gives a patient everything held about them, and only them', async () => {
    const mine = await clinic.newRequest();
    await clinic.newRequest();
    const { body } = await clinic
      .call(mine.cookie, 'get', '/account/data')
      .expect(200);
    expect(body.mobile).toBe(mine.mobile);
    expect(
      body.requests.map((r: { reference: string }) => r.reference),
    ).toEqual([mine.reference]);
    expect(body.consents).toHaveLength(2);
    const people = await clinic.call(mine.cookie, 'get', '/account/people');
    expect(people.body).toMatchObject([
      { name: 'مريض تجريبي', relation: 'self', isBusy: true },
    ]);
  });

  it('stops using health data when consent is withdrawn', async () => {
    const before = (await readdir(test.filesDir)).length;
    const { cookie, reference } = await clinic.newRequest({}, [photo]);
    await clinic
      .call(cookie, 'post', `/account/requests/${reference}/withdraw-consent`)
      .expect(204);
    expect(await clinic.statusOf(cookie, `/requests/${reference}`)).toBe(
      'cancelled',
    );
    expect(await readdir(test.filesDir)).toHaveLength(before);
    expect(await test.model(Consent).countDocuments({ withdrawn: true })).toBe(
      1,
    );
    const stranger = await clinic.patients.signIn();
    await clinic
      .call(stranger, 'post', `/account/requests/${reference}/withdraw-consent`)
      .expect(404);
  });

  it('deletes an account, its names and its files', async () => {
    const { cookie, mobile, reference } = await clinic.newRequest(
      { patient: { relation: 'family', name: 'اسم يتمسح', isMinor: false } },
      [photo],
    );
    await clinic.call(cookie, 'post', '/account/delete').expect(204);
    await clinic.call(cookie, 'get', `/requests/${reference}`).expect(401);
    expect(
      await test.model(Patient).countDocuments({ name: 'اسم يتمسح' }),
    ).toBe(0);
    // The same number starts again with nothing.
    await test.model(SignInCode).deleteMany({ mobile });
    const again = await clinic.patients.signIn(mobile);
    expect((await clinic.call(again, 'get', '/requests')).body).toEqual([]);
    await clinic.call(clinic.staff, 'post', '/account/delete').expect(401);
  });

  it('remembers searches that found nothing, without numbers', async () => {
    const search = (q: string) =>
      test
        .http()
        .get(`/api/v1/catalogue/search?q=${encodeURIComponent(q)}`)
        .expect(200);
    await search('تحليل غير موجود');
    await search('تحليل غير موجود');
    await search('01012345678');
    const { body } = await clinic.call(admin, 'get', '/admin/catalogue');
    expect(body.emptySearches).toMatchObject([
      { text: 'تحليل غير موجود', count: 2 },
    ]);
  });

  it('adds and hides items, and a new deploy keeps that', async () => {
    const item = {
      kind: 'test',
      name: { ar: 'زنك', en: 'Zinc' },
      synonyms: ['zn'],
      needsSide: false,
      active: true,
    };
    const save = (slug: string, body: object) =>
      clinic.call(admin, 'put', `/admin/catalogue/${slug}`, body).expect(204);
    const add = (slug: string, body: object) =>
      clinic.call(admin, 'post', `/admin/catalogue/${slug}`, body);
    await clinic.call(admin, 'put', '/admin/catalogue/zinc', item).expect(404);
    await add('zinc', item).expect(204);
    await add('zinc', item).expect(409);
    await save('tsh', { ...item, name: { ar: 'تي اس اتش', en: 'TSH' } });
    await test.seed();
    const names = async () =>
      (await test.http().get('/api/v1/catalogue/items?kind=test')).body.map(
        ({ name }: { name: { ar: string } }) => name.ar,
      );
    expect(await names()).toEqual(expect.arrayContaining(['زنك', 'تي اس اتش']));
    await save('zinc', { ...item, active: false });
    expect(await names()).not.toContain('زنك');
    await clinic
      .call(clinic.staff, 'put', '/admin/catalogue/zinc', item)
      .expect(403);
  });

  it('takes a failed search off the list once it is solved', async () => {
    const search = (q: string) =>
      test
        .http()
        .get(`/api/v1/catalogue/search?q=${encodeURIComponent(q)}`)
        .expect(200);
    await search('كوكتيل');
    await search('سلينيوم');
    const missed = async () =>
      (
        await clinic.call(admin, 'get', '/admin/catalogue').expect(200)
      ).body.emptySearches.map(({ text }: { text: string }) => text);
    expect(await missed()).toEqual(
      expect.arrayContaining(['كوكتيل', 'سلينيوم']),
    );
    await clinic
      .call(admin, 'post', '/admin/catalogue/searches/ignore', {
        text: 'كوكتيل',
      })
      .expect(204);
    await clinic
      .call(admin, 'post', '/admin/catalogue/selenium', {
        kind: 'test',
        name: { ar: 'سلينيوم', en: 'Selenium' },
        synonyms: [],
        needsSide: false,
        active: true,
      })
      .expect(204);
    await search('كوكتيل');
    const left = await missed();
    expect(left).not.toContain('كوكتيل');
    expect(left).not.toContain('سلينيوم');
  });

  it('opens a service in one area, and records who did it', async () => {
    const set = (body: object) =>
      clinic
        .call(admin, 'put', '/admin/service-states/doctor-visit', body)
        .expect(204);
    const bookable = async (area: string) =>
      (await test.http().get(`/api/v1/services/doctor-visit?area=${area}`)).body
        .bookable;
    await set({ area: 'maadi', state: 'pilot' });
    expect(await bookable('maadi')).toBe(true);
    expect(await bookable('shubra')).toBe(false);
    await set({ area: 'maadi', state: null });
    expect(await bookable('maadi')).toBe(false);

    await clinic
      .call(admin, 'put', '/admin/areas/badr', { active: false })
      .expect(204);
    await test.http().get('/api/v1/services?area=badr').expect(404);
    const { body } = await clinic.call(admin, 'get', '/admin/audit');
    expect(body.entries[0]).toMatchObject({
      action: 'area_changed',
      to: 'closed',
      by: 'team',
    });
    expect(body.entries[0].about.en).toContain('Badr');
  });
});
