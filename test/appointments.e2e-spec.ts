import { randomUUID } from 'node:crypto';
import { Appointment } from '../src/appointments/appointment.schema.js';
import { addDays, cairoDate } from '../src/shared/cairo-date.js';
import { Clinic } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Doctors and appointments (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let admin: string;
  let reception: string;
  let branchId: string;
  let practiceId: string;
  const tomorrow = addDays(cairoDate(new Date()), 1);

  const schedule = {
    fees: { clinic: 35_000, call: 25_000, home: 60_000 },
    followUpDays: 14,
    insurers: ['تأمين تجريبي'],
    hours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({
      day,
      from: '10:00',
      to: '14:00',
    })),
    minutesPerVisit: 30,
    daysOff: [],
    homeAreas: ['maadi'],
  };
  const doctor = {
    name: { ar: 'د. سارة منصور', en: 'Dr. Sara Mansour' },
    specialty: 'internal',
    rank: 'consultant',
    gender: 'female',
    about: { ar: '', en: '' },
    languages: ['ar'],
    licenceNumber: '555',
  };

  const call = (...args: Parameters<Clinic['call']>) => clinic.call(...args);
  const search = async (query = '') =>
    (await test.http().get(`/api/v1/doctors?${query}`).expect(200)).body;
  const freeTimes = async (date = tomorrow): Promise<string[]> =>
    (
      await test
        .http()
        .get(`/api/v1/doctors/practices/${practiceId}/slots`)
        .query({ from: date, days: 1 })
        .expect(200)
    ).body[0].times;
  const form = (slotAt: string, changes: object = {}) => ({
    submissionId: randomUUID(),
    practiceId,
    type: 'clinic',
    slotAt,
    fee: 35_000,
    reason: 'كشف دوري',
    patient: { relation: 'self', name: 'منى سعيد' },
    healthConsent: true,
    termsConsent: true,
    ...changes,
  });
  const newAppointment = async (changes: object = {}) => {
    const cookie = await clinic.patients.signIn();
    const [slotAt] = await freeTimes();
    const { body } = await call(
      cookie,
      'post',
      '/appointments',
      form(slotAt, changes),
    ).expect(201);
    const path = `/appointments/${body.code}`;
    const status = async () =>
      (await call(cookie, 'get', path).expect(200)).body.status;
    return { cookie, path, code: body.code as string, slotAt, status };
  };
  const answer = (code: string, action: string, body?: object) =>
    call(reception, 'post', `/clinic/appointments/${code}/${action}`, body);

  beforeAll(async () => {
    test = await startTestApp('appointments');
    clinic = await Clinic.open(test);
    admin = (await clinic.addStaff('admin')).cookie;
    branchId = await clinic.addBranch('clinic');
    reception = (await clinic.addStaff('provider', [branchId])).cookie;
    for (const service of ['doctor-visit', 'doctor-call', 'home-visit']) {
      await call(admin, 'put', `/admin/service-states/${service}`, {
        state: 'pilot',
      }).expect(204);
    }
    await call(admin, 'put', '/admin/doctors/sara-mansour', doctor).expect(204);
    await call(
      admin,
      'put',
      `/admin/doctors/sara-mansour/clinics/${branchId}`,
      schedule,
    ).expect(204);
  });
  afterAll(() => test.close());

  it('shows a doctor only after the licence is checked', async () => {
    expect(await search()).toHaveLength(0);
    await call(admin, 'put', '/admin/doctors/sara-mansour/verified', {
      verified: true,
    }).expect(204);
    const [found] = await search();
    expect(found).toMatchObject({
      fee: 35_000,
      doctor: { slug: 'sara-mansour', specialty: { slug: 'internal' } },
    });
    expect(JSON.stringify(found)).not.toMatch(/licence|phone/);
    practiceId = found.practice.id;
    await test.http().get('/api/v1/doctors/sara-mansour').expect(200);
    await test.http().get('/api/v1/doctors/nobody').expect(404);
  });

  it.each([
    ['q=سارة', 1],
    ['q=باطنه', 1],
    ['q=كريم', 0],
    ['area=maadi', 1],
    ['area=shubra', 0],
    ['area=shubra&type=call', 1],
    ['area=shubra&type=home', 0],
    ['gender=male', 0],
    ['maxFee=30000', 0],
    ['maxFee=30000&type=call', 1],
    ['specialty=dermatology', 0],
    ['service=veterinary', 0],
  ])('searches by %s', async (query, count) => {
    expect(await search(query)).toHaveLength(count);
  });

  it('confirms only after the clinic agrees, and then shows the contact', async () => {
    const { cookie, path, code, slotAt, status } = await newAppointment();
    expect(await freeTimes()).not.toContain(slotAt);
    const waiting = await call(reception, 'get', '/clinic?tab=new');
    const row = waiting.body.appointments.find(
      (a: { code: string }) => a.code === code,
    );
    expect(row.patient).toBeNull();
    expect((await call(cookie, 'get', path)).body.contact).toBeNull();

    await answer(code, 'confirm').expect(204);
    expect(await status()).toBe('confirmed');
    expect((await call(cookie, 'get', path)).body.contact.phone).toBeTruthy();
    const upcoming = await call(reception, 'get', '/clinic?tab=upcoming');
    expect(upcoming.body.appointments[0].patient).toMatchObject({
      name: 'منى سعيد',
      reason: 'كشف دوري',
    });
    await answer(code, 'complete').expect(409);
    await call(cookie, 'post', `${path}/cancel`).expect(204);
    expect(await freeTimes()).toContain(slotAt);
  });

  it('gives one time to one patient only', async () => {
    const [slotAt] = await freeTimes();
    const cookies = await Promise.all(
      [1, 2, 3].map(() => clinic.patients.signIn()),
    );
    const answers = await Promise.all(
      cookies.map((cookie) =>
        call(cookie, 'post', '/appointments', form(slotAt)),
      ),
    );
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
    const same = form((await freeTimes())[0]);
    const first = await call(cookies[0], 'post', '/appointments', same);
    const again = await call(cookies[0], 'post', '/appointments', same);
    expect(again.body.code).toBe(first.body.code);
  });

  it('refuses a time outside the hours, an old price and a closed service', async () => {
    const cookie = await clinic.patients.signIn();
    const [slotAt] = await freeTimes();
    const send = (body: object) => call(cookie, 'post', '/appointments', body);
    await send(form(`${tomorrow}T01:00:00Z`)).expect(409);
    await send(form(slotAt, { fee: 30_000 })).expect(409);
    await send(form(slotAt, { type: 'home', fee: 60_000 })).expect(400);
    const home = {
      type: 'home',
      fee: 60_000,
      homeAddress: 'شارع 9، عمارة 3، الدور 2',
    };
    const far = await send(form(slotAt, { ...home, area: 'shubra' }));
    expect(far.body.error.code).toBe('service_not_open');
    await send(form(slotAt, { ...home, area: 'maadi' })).expect(201);
  });

  it('lets the clinic offer another time, and the patient accept it', async () => {
    const { cookie, path, code, status } = await newAppointment();
    const other = (await freeTimes(addDays(tomorrow, 1)))[2];
    await answer(code, 'propose', { slotAt: other }).expect(204);
    await call(cookie, 'post', `${path}/accept-time`, {
      slotAt: other,
    }).expect(204);
    expect(await status()).toBe('confirmed');
    expect(await freeTimes(addDays(tomorrow, 1))).not.toContain(other);

    const another = (await freeTimes(addDays(tomorrow, 1)))[0];
    await call(cookie, 'post', `${path}/reschedule`, {
      slotAt: another,
    }).expect(204);
    expect(await status()).toBe('awaiting');
  });

  it('takes commission for completed appointments', async () => {
    const { cookie, path, code } = await newAppointment({
      type: 'call',
      fee: 25_000,
    });
    await answer(code, 'confirm').expect(204);
    await test
      .model(Appointment)
      .updateOne({ code }, { slotAt: new Date(Date.now() - 1000) });
    await answer(code, 'complete').expect(204);
    await call(cookie, 'post', `${path}/feedback`, { visited: false }).expect(
      204,
    );
    const disputes = await call(admin, 'get', '/finance/disputes').expect(200);
    expect(disputes.body).toMatchObject([
      { code, reason: 'not_visited', agreedAmount: 25_000 },
    ]);
  });

  it('keeps clinics and patients apart', async () => {
    const { path, code } = await newAppointment();
    const stranger = await clinic.patients.signIn();
    await call(stranger, 'get', path).expect(404);
    await call(stranger, 'get', '/clinic').expect(403);
    const otherBranch = await clinic.addBranch('clinic');
    const other = (await clinic.addStaff('place_manager', [otherBranch]))
      .cookie;
    const manager = (await clinic.addStaff('place_manager', [branchId])).cookie;
    await call(other, 'post', `/clinic/appointments/${code}/confirm`).expect(
      404,
    );
    const save = (cookie: string) =>
      call(cookie, 'put', `/clinic/schedules/${practiceId}`, schedule);
    await save(other).expect(404);
    // Reception answers patients. Prices and hours are the manager's.
    await save(reception).expect(403);
    await save(manager).expect(204);

    const own = await call(manager, 'get', '/clinic/schedules').expect(200);
    expect(own.body).toMatchObject([{ id: practiceId, isOpen: true }]);
    const theirs = await call(other, 'get', '/clinic/schedules').expect(200);
    expect(theirs.body).toEqual([]);
  });

  it('erases addresses and reasons with the account', async () => {
    const { cookie, code } = await newAppointment();
    const copy = await call(cookie, 'get', '/account/data').expect(200);
    expect(copy.body.appointments).toHaveLength(1);
    await call(cookie, 'post', '/account/delete').expect(204);
    const row = await test.model(Appointment).findOne({ code }).orFail();
    expect(row.reason).toBeUndefined();
    expect(row.status).toBe('cancelled');
  });
});
