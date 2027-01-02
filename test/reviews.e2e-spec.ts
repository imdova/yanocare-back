import { Types } from 'mongoose';
import { Appointment } from '../src/appointments/appointment.schema.js';
import { Booking } from '../src/bookings/booking.schema.js';
import { Clinic, labSlot, scanSlot } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Reviews (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;

  beforeAll(async () => {
    test = await startTestApp('reviews');
    clinic = await Clinic.open(test);
  });
  afterAll(() => test.close());

  const get = async (path: string, cookie = clinic.staff) =>
    (await clinic.call(cookie, 'get', `/ops/reviews${path}`).expect(200)).body;
  const follow = (code: string, body: object, cookie = clinic.staff) =>
    clinic.call(cookie, 'post', `/ops/reviews/${code}/follow-ups`, body);
  const weakTask = async () =>
    (await clinic.call(clinic.staff, 'get', '/staff/home/tasks')).body.find(
      ({ key }: { key: string }) => key === 'reviews',
    );

  /** A completed lab visit that the patient rated. */
  async function reviewed(rating: number, comment = '') {
    const booking = await clinic.newBooking();
    await clinic.confirm(booking.a, labSlot).expect(204);
    await clinic.confirm(booking.b, scanSlot).expect(204);
    await test
      .model(Booking)
      .updateOne(
        { code: booking.a },
        { 'visit.slotAt': new Date(Date.now() - 1000) },
      );
    await clinic
      .call(clinic.staff, 'post', `/staff/bookings/${booking.a}/complete`)
      .expect(204);
    await clinic
      .call(booking.cookie, 'post', `/bookings/${booking.a}/review`, {
        rating,
        comment,
      })
      .expect(204);
    return booking;
  }

  it('keeps a weak rating waiting until a call settles it', async () => {
    const { a, mobile } = await reviewed(1, 'استنيت ساعتين');
    await reviewed(5);
    expect(await weakTask()).toMatchObject({
      count: 1,
      since: expect.any(String),
      dueAt: expect.any(String),
    });
    const list = await get('');
    expect(list).toMatchObject({ counts: { weak: 1, all: 2 }, total: 1 });
    expect(list.reviews[0]).toMatchObject({
      code: a,
      kind: 'lab',
      place: clinic.lab,
      rating: 1,
      comment: 'استنيت ساعتين',
      lastOutcome: null,
    });

    await follow(a, { outcome: 'forgotten' }).expect(400);
    await follow(a, { outcome: 'no_answer' }).expect(204);
    expect((await get('')).reviews[0].lastOutcome).toBe('no_answer');
    await follow(a, { outcome: 'solved', note: 'اعتذرنا له' }).expect(204);
    expect((await get('')).counts).toEqual({ weak: 0, all: 2 });
    expect((await weakTask()).count).toBe(0);

    expect(await get(`/${a}`)).toMatchObject({
      rating: 1,
      patient: { mobile },
      phone: '0220000000',
      followUps: [
        { outcome: 'solved', note: 'اعتذرنا له' },
        { outcome: 'no_answer', note: null },
      ],
    });
  });

  it('puts doctors beside places, and filters', async () => {
    const at = new Date();
    await test.model(Appointment).create({
      code: '555555-D',
      userId: new Types.ObjectId(),
      submissionId: 'x',
      patientId: new Types.ObjectId(),
      practiceId: new Types.ObjectId(),
      branchId: new Types.ObjectId(),
      doctorSlug: 'dr-test',
      doctorAr: 'د. تجريبي',
      doctorEn: 'Dr. Test',
      type: 'clinic',
      fee: 30_000,
      slotAt: at,
      locale: 'ar',
      status: 'completed',
      askedAt: at,
      review: { rating: 2, comment: '', at },
    });
    const codes = async (query: string) =>
      (await get(`?view=all&${query}`)).reviews.map(
        ({ code }: { code: string }) => code,
      );
    expect(await codes('kind=doctor')).toEqual(['555555-D']);
    expect(await codes('place=dr-test')).toEqual(['555555-D']);
    expect(await codes('rating=5')).toHaveLength(1);
    expect(await codes('commented=yes')).toHaveLength(1);
    await clinic.call(clinic.staff, 'get', '/ops/reviews?rating=9').expect(400);

    const places = await get('/places');
    expect(places).toMatchObject([
      { place: 'dr-test', kind: 'doctor', average: 2, count: 1 },
      { place: clinic.lab, kind: 'lab', average: 3, split: [1, 0, 0, 0, 1] },
    ]);
  });

  it('gives patients their own words back, and erases them on request', async () => {
    const { a, cookie } = await reviewed(2, 'تعليق خاص');
    await follow(a, { outcome: 'call_place', note: 'نسأل المعمل' }).expect(204);
    const { body } = await clinic.call(cookie, 'get', '/account/data');
    const copy = JSON.stringify(body);
    expect(copy).toContain('تعليق خاص');
    expect(copy).toContain('نسأل المعمل');
    expect(copy).not.toContain('actorUserId');

    await clinic.call(cookie, 'post', '/account/delete').expect(204);
    const after = await get(`/${a}`);
    expect(after).toMatchObject({
      rating: 2,
      comment: '',
      followUps: [{ outcome: 'call_place', note: null }],
    });
  });

  it('is closed to places and patients', async () => {
    const { cookie: lab } = await clinic.addStaff('provider', [clinic.lab]);
    for (const who of [lab, await clinic.patients.signIn()]) {
      await clinic.call(who, 'get', '/ops/reviews').expect(403);
      await follow('555555-D', { outcome: 'solved' }, who).expect(403);
    }
  });
});
