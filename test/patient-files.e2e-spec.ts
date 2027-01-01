import { User } from '../src/auth/user.schema.js';
import { FileView } from '../src/patient-files/file-view.schema.js';
import { Clinic } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Patient files (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;

  beforeAll(async () => {
    test = await startTestApp('patient_files');
    clinic = await Clinic.open(test);
  });
  afterAll(() => test.close());

  const search = (text: string, cookie = clinic.staff) =>
    clinic.call(cookie, 'post', '/ops/patients/search', { text });
  const open = (id: string, body: object, cookie = clinic.staff) =>
    clinic.call(cookie, 'post', `/ops/patients/${id}/open`, body);
  const file = (id: string, cookie = clinic.staff) =>
    clinic.call(cookie, 'get', `/ops/patients/${id}`);
  const called = { reason: 'patient_called' };

  it('finds one patient by mobile, request number or booking code', async () => {
    const { mobile, reference, a } = await clinic.newBooking();
    for (const text of [mobile, reference, a]) {
      const { body } = await search(text).expect(200);
      expect(body).toEqual([
        {
          id: expect.any(String),
          name: 'مريض تجريبي',
          mobile: `${mobile.slice(2, 6)}•••${mobile.slice(-4)}`,
          itemCount: 1,
          lastAt: expect.any(String),
        },
      ]);
    }
    expect((await search('01299999999').expect(200)).body).toEqual([]);
    await search('مريض').expect(400);
  });

  it('opens only after a reason, for half an hour', async () => {
    const { mobile, reference } = await clinic.newRequest();
    const [{ id }] = (await search(mobile)).body;
    expect((await file(id).expect(403)).body.error.code).toBe('reason_needed');
    await open(id, { reason: 'other' }).expect(400);
    await open(id, called).expect(204);

    const { body } = await file(id).expect(200);
    expect(body).toMatchObject({
      name: 'مريض تجريبي',
      mobile,
      opened: { reason: 'patient_called', text: null },
      people: [{ name: 'مريض تجريبي', relation: 'self' }],
      items: [
        {
          kind: 'request',
          reference,
          status: 'submitted',
          person: 'مريض تجريبي',
          itemCount: 3,
          nextStep: 'send_offers',
        },
      ],
      consent: { given: true },
      reviews: [],
      complaints: [],
      views: null,
    });
    const recent = await clinic.call(
      clinic.staff,
      'get',
      '/ops/patients/recent',
    );
    expect(recent.body[0]).toMatchObject({ id, reason: 'patient_called' });

    const other = await clinic.addStaff('operations');
    await file(id, other.cookie).expect(403);
    await test
      .model(FileView)
      .updateMany({}, { at: new Date(Date.now() - 31 * 60_000) });
    await file(id).expect(403);
  });

  it('shows administrators who looked and why', async () => {
    const { mobile } = await clinic.newRequest();
    const [{ id }] = (await search(mobile)).body;
    await open(id, { reason: 'other', text: 'مراجعة شكوى' }).expect(204);
    const admin = await clinic.addStaff('admin');
    await file(id, admin.cookie).expect(403);
    await open(id, { reason: 'complaint' }, admin.cookie).expect(204);
    const { body } = await file(id, admin.cookie).expect(200);
    expect(body.views).toMatchObject([
      { reason: 'complaint' },
      { reason: 'other', text: 'مراجعة شكوى' },
    ]);
  });

  it('shows consent as withdrawn, and loses the file with the account', async () => {
    const { cookie, mobile, path } = await clinic.newRequest().then((one) => ({
      ...one,
      path: `/account/requests/${one.reference}/withdraw-consent`,
    }));
    const [{ id }] = (await search(mobile)).body;
    await open(id, called).expect(204);
    await clinic.call(cookie, 'post', path).expect(204);
    expect((await file(id)).body.consent.given).toBe(false);

    const copy = await clinic.call(cookie, 'get', '/account/data').expect(200);
    expect(JSON.stringify(copy.body)).toContain('patient_called');
    await clinic.call(cookie, 'post', '/account/delete').expect(204);
    await file(id).expect(404);
    await open(id, called).expect(404);
    expect((await search(mobile)).body).toEqual([]);
  });

  it('never opens the account of a colleague, and is closed to others', async () => {
    const { cookie, email } = await clinic.addStaff('provider', [clinic.lab]);
    const { _id } = await test.model(User).findOne({ email }).orFail();
    await open(_id.toString(), called).expect(404);
    const patient = await clinic.patients.signIn();
    const finance = await clinic.addStaff('finance');
    for (const who of [cookie, patient, finance.cookie]) {
      await search('01000000000', who).expect(403);
      await open(_id.toString(), called, who).expect(403);
    }
  });
});
