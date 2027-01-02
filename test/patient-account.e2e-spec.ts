import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { MedicineOrder } from '../src/medicine-orders/medicine-order.schema.js';
import { Clinic, labSlot } from './clinic.js';
import { photo } from './patient.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('A patient’s own account (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;

  const call = (...args: Parameters<Clinic['call']>) => clinic.call(...args);
  const get = async (cookie: string, path: string) =>
    (await call(cookie, 'get', `/account/${path}`).expect(200)).body;

  beforeAll(async () => {
    test = await startTestApp('patient-account');
    clinic = await Clinic.open(test);
    const admin = (await clinic.addStaff('admin')).cookie;
    for (const service of ['medicines', 'ask-a-doctor']) {
      await call(admin, 'put', `/admin/service-states/${service}`, {
        state: 'pilot',
      }).expect(204);
    }
  });
  afterAll(() => test.close());

  const newOrder = async (cookie: string) => {
    const { body } = await test
      .http()
      .post('/api/v1/medicine-orders')
      .set('Cookie', cookie)
      .field(
        'order',
        JSON.stringify({
          submissionId: randomUUID(),
          patient: { relation: 'family', name: 'والدتي', isMinor: false },
          area: 'maadi',
          items: [{ name: 'كونكور 5', quantity: 1 }],
          address: 'شارع 9، عمارة 12',
          deliverAt: 'now',
          substitutes: 'ask',
          healthConsent: true,
          termsConsent: true,
        }),
      )
      .attach('photos', photo, 'a.jpg')
      .expect(201);
    return body.reference as string;
  };

  it('keeps the names of a family, each one once', async () => {
    const cookie = await clinic.patients.signIn();
    const stranger = await clinic.patients.signIn();
    const add = (name: string) =>
      call(cookie, 'post', '/account/people', { name });
    await add('والدتي').expect(204);
    await add('والدتي').expect(204);
    await add('كريم').expect(204);
    await add('ك').expect(400);
    const people = await get(cookie, 'people');
    expect(people).toMatchObject([
      { name: 'كريم', relation: 'family', isBusy: false },
      { name: 'والدتي', relation: 'family', isBusy: false },
    ]);
    const path = `/account/people/${people[0].id}`;
    await call(stranger, 'put', path, { name: 'حد' }).expect(404);
    await call(stranger, 'post', `${path}/remove`).expect(404);
    await call(cookie, 'put', path, { name: 'والدتي' }).expect(409);
    await call(cookie, 'put', path, { name: 'كريم عادل' }).expect(204);
    await call(cookie, 'post', `${path}/remove`).expect(204);
    expect(await get(cookie, 'people')).toHaveLength(1);
    // A name that is added again comes back.
    await add('كريم عادل').expect(204);
    expect(await get(cookie, 'people')).toHaveLength(2);
  });

  it('leaves a name alone while a request uses it', async () => {
    const { cookie, reference } = await clinic.newRequest();
    const [person] = await get(cookie, 'people');
    expect(person.isBusy).toBe(true);
    const path = `/account/people/${person.id}`;
    const refused = await call(cookie, 'put', path, { name: 'اسم تاني' });
    expect(refused.body.error.code).toBe('person_is_busy');
    await call(cookie, 'post', `${path}/remove`).expect(409);
    await call(cookie, 'post', `/requests/${reference}/cancel`).expect(204);
    await call(cookie, 'put', path, { name: 'اسم تاني' }).expect(204);
    expect((await get(cookie, 'summary')).names).toEqual({
      [reference]: 'اسم تاني',
    });
  });

  it('shows the next visits, and a new time to agree to', async () => {
    const { cookie, reference, a, b } = await clinic.newBooking();
    expect(await get(cookie, 'summary')).toMatchObject({
      newTimes: [],
      visits: [],
    });
    await clinic.confirm(a, labSlot).expect(204);
    await call(clinic.staff, 'post', `/staff/bookings/${b}/propose`, {
      slotAt: labSlot,
    }).expect(204);
    expect(await get(cookie, 'summary')).toMatchObject({
      newTimes: [reference],
      visits: [
        { reference, slotAt: labSlot, branch: { en: 'Maadi' }, isHome: false },
      ],
    });
  });

  it('takes a consent back for every kind of thing', async () => {
    const files = (await readdir(test.filesDir)).length;
    const { cookie, reference } = await clinic.newRequest({}, [photo]);
    const order = await newOrder(cookie);
    await call(cookie, 'post', '/doctor-questions', {
      submissionId: randomUUID(),
      specialty: 'internal',
      ageGroup: 'adult',
      text: 'ينفع أشرب مية قبل تحليل السكر الصايم ولا لأ؟',
      healthConsent: true,
    }).expect(204);

    const consents = await get(cookie, 'consents');
    expect(consents).toMatchObject([
      { kind: 'question', reference: null, withdrawnAt: null },
      { kind: 'medicines', reference: order },
      { kind: 'tests', reference },
    ]);
    const stranger = await clinic.patients.signIn();
    for (const { id } of consents) {
      const path = `/account/consents/${id}/withdraw`;
      await call(stranger, 'post', path).expect(404);
      await call(cookie, 'post', path).expect(204);
      await call(cookie, 'post', path).expect(204);
    }
    expect(await readdir(test.filesDir)).toHaveLength(files);
    expect(await clinic.statusOf(cookie, `/requests/${reference}`)).toBe(
      'cancelled',
    );
    expect(await clinic.statusOf(cookie, `/medicine-orders/${order}`)).toBe(
      'cancelled',
    );
    expect((await call(cookie, 'get', '/doctor-questions')).body).toEqual([]);
    const after = await get(cookie, 'consents');
    expect(after).toHaveLength(3);
    expect(after[0]).toMatchObject({ kind: null });
    for (const { withdrawnAt } of after) expect(withdrawnAt).not.toBeNull();
  });

  it('keeps the address until an order on its way arrives', async () => {
    const cookie = await clinic.patients.signIn();
    const reference = await newOrder(cookie);
    const setStatus = (status: 'on_the_way' | 'delivered') =>
      test.model(MedicineOrder).updateOne({ reference }, { status });
    await setStatus('on_the_way');
    const [{ id }] = await get(cookie, 'consents');
    const path = `/account/consents/${id}/withdraw`;
    const refused = await call(cookie, 'post', path).expect(409);
    expect(refused.body.error.code).toBe('order_is_coming');
    expect((await get(cookie, 'consents'))[0].withdrawnAt).toBeNull();
    await setStatus('delivered');
    await call(cookie, 'post', path).expect(204);
    const order = await test
      .model(MedicineOrder)
      .findOne({ reference })
      .orFail();
    expect(order).toMatchObject({ status: 'delivered', address: undefined });
  });

  it('signs out on every device', async () => {
    const mobile = clinic.patients.newMobile();
    const phone = await clinic.patients.signIn(mobile);
    await call(phone, 'post', '/account/sign-out-everywhere').expect(204);
    await call(phone, 'get', '/account/people').expect(401);
    await call(clinic.staff, 'get', '/account/summary').expect(401);
  });
});
