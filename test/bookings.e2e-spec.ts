import type { Types } from 'mongoose';
import { Booking } from '../src/bookings/booking.schema.js';
import { StatusEvent } from '../src/lab-scan-requests/status-event.schema.js';
import { Quote } from '../src/offers/quote.schema.js';
import { cairoDate } from '../src/shared/cairo-date.js';
import { Clinic, inDays, labSlot, scanSlot } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Offers and bookings (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;

  beforeAll(async () => {
    test = await startTestApp('bookings');
    clinic = await Clinic.open(test);
  });
  afterAll(() => test.close());

  it('closes the operations routes to patients', async () => {
    const { cookie, reference } = await clinic.newRequest();
    const { body } = await clinic
      .call(
        cookie,
        'post',
        `/ops/requests/${reference}/offers`,
        clinic.offers(),
      )
      .expect(403);
    expect(body.error.code).toBe('work_account_needed');
  });

  it('asks one question and takes the answer once', async () => {
    const { cookie, mobile, reference } = await clinic.newRequest();
    const path = `/requests/${reference}`;
    await clinic
      .call(clinic.staff, 'post', `/ops${path}/question`, {
        question: { ar: 'هل السطر ده فيتامين د؟' },
      })
      .expect(204);
    expect(test.sms.last.get(mobile)).toContain(`/account${path}`);
    expect(test.sms.last.get(mobile)).not.toContain('فيتامين');

    const { body } = await clinic.call(cookie, 'get', path);
    expect(body).toMatchObject({
      status: 'needs_answer',
      question: { ar: 'هل السطر ده فيتامين د؟' },
    });
    const answer = () =>
      clinic.call(cookie, 'post', `${path}/answer`, { answer: 'yes' });
    await answer().expect(204);
    await answer().expect(409);
    expect(await clinic.statusOf(cookie, path)).toBe('in_review');
  });

  it('shows offers with totals, and never a missing item as complete', async () => {
    const { cookie, reference } = await clinic.newRequest();
    const path = `/requests/${reference}/offers`;
    await clinic.call(cookie, 'get', path).expect(404);
    await clinic
      .call(
        clinic.staff,
        'post',
        `/ops${path}`,
        clinic.offers([
          clinic.labVisit({
            lines: [
              { slug: 'cbc', price: 18_000 },
              { slug: 'vitamin-d', price: null },
            ],
          }),
          clinic.scanVisit(),
        ]),
      )
      .expect(201);
    const { body } = await clinic.call(cookie, 'get', path).expect(200);
    expect(body.offers[0]).toMatchObject({
      total: 208_000,
      availableItems: 2,
      itemCount: 3,
      tags: ['nearest', 'cheapest', 'earliest'],
    });
    expect(JSON.stringify(body)).not.toContain('0220000000');
    await clinic.call(await clinic.patients.signIn(), 'get', path).expect(404);
  });

  it('refuses offers that are incomplete, misplaced or unverified', async () => {
    const { reference } = await clinic.newRequest();
    const bad: [object[], string][] = [
      [[clinic.labVisit()], 'offer_items_mismatch'],
      [
        [clinic.labVisit({ branchId: clinic.scans }), clinic.scanVisit()],
        'offer_items_mismatch',
      ],
      [
        [clinic.labVisit({ branchId: clinic.unverified }), clinic.scanVisit()],
        'branch_not_found',
      ],
      [
        [clinic.labVisit({ slotAt: inDays(-1) }), clinic.scanVisit()],
        'slot_invalid',
      ],
      [
        [clinic.labVisit({ homeCollectionFee: 5_000 }), clinic.scanVisit()],
        'offer_items_mismatch',
      ],
    ];
    for (const [visits, code] of bad) {
      const { body } = await clinic.call(
        clinic.staff,
        'post',
        `/ops/requests/${reference}/offers`,
        clinic.offers(visits),
      );
      expect(body.error.code).toBe(code);
    }
  });

  it('adds the home collection fee to the total', async () => {
    const { cookie, reference } = await clinic.newRequest({
      homeCollection: true,
      homeAddress: 'شارع 9، عمارة 5، شقة 2',
      items: [{ slug: 'cbc' }],
    });
    const path = `/requests/${reference}/offers`;
    const visit = clinic.labVisit({
      lines: [{ slug: 'cbc', price: 20_000 }],
      homeCollectionFee: 5_000,
    });
    await clinic
      .call(clinic.staff, 'post', `/ops${path}`, clinic.offers([visit]))
      .expect(201);
    const { body } = await clinic.call(cookie, 'get', path).expect(200);
    expect(body.offers[0].total).toBe(25_000);
  });

  it('keeps old offers when new ones are sent, and only the new ones count', async () => {
    const { cookie, reference } = await clinic.newRequest();
    const path = `/requests/${reference}/offers`;
    const first = await clinic.call(
      clinic.staff,
      'post',
      `/ops${path}`,
      clinic.offers(),
    );
    await clinic
      .call(clinic.staff, 'post', `/ops${path}`, clinic.offers())
      .expect(201);
    const { body } = await clinic
      .call(cookie, 'post', `${path}/${first.body.offers[0].id}/accept`)
      .expect(409);
    expect(body.error.code).toBe('request_changed');
  });

  it('lets expired offers be refreshed but not accepted', async () => {
    const { cookie, reference } = await clinic.newRequest();
    const path = `/requests/${reference}`;
    const sent = await clinic
      .call(clinic.staff, 'post', `/ops${path}/offers`, {
        ...clinic.offers(),
        expiresAt: new Date(Date.now() + 700).toISOString(),
      })
      .expect(201);
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(await clinic.statusOf(cookie, path)).toBe('expired');
    const { body } = await clinic
      .call(cookie, 'post', `${path}/offers/${sent.body.offers[0].id}/accept`)
      .expect(409);
    expect(body.error.code).toBe('offers_expired');
    await clinic.call(cookie, 'post', `${path}/offers/refresh`).expect(204);
    expect(await clinic.statusOf(cookie, path)).toBe('in_review');
  });

  it('books once when the same offer is chosen twice at the same moment', async () => {
    const { cookie, reference } = await clinic.newRequest();
    const path = `/requests/${reference}/offers`;
    const sent = await clinic.call(
      clinic.staff,
      'post',
      `/ops${path}`,
      clinic.offers(),
    );
    const accept = () =>
      clinic.call(cookie, 'post', `${path}/${sent.body.offers[0].id}/accept`);
    const results = await Promise.all([accept(), accept()]);
    expect(results.map((r) => r.status)).toEqual([204, 204]);
    const number = reference.replace('YC-', '');
    expect(
      await test
        .model(Booking)
        .countDocuments({ code: new RegExp(`^${number}-`) }),
    ).toBe(2);
  });

  it('says confirmed only when every place has agreed', async () => {
    const { cookie, mobile, path, a, b } = await clinic.newBooking();
    expect(await clinic.statusOf(cookie, path)).toBe('accepted');
    const wrongTime = await clinic.confirm(a, inDays(5)).expect(400);
    expect(wrongTime.body.error.code).toBe('slot_invalid');
    await clinic.confirm(a, labSlot).expect(204);
    expect(await clinic.statusOf(cookie, path)).toBe('accepted');
    await clinic.confirm(b, scanSlot).expect(204);
    expect(await clinic.statusOf(cookie, path)).toBe('confirmed');
    expect(test.sms.last.get(mobile)).toContain('مؤكد');

    const { body } = await clinic
      .call(cookie, 'get', `${path}/bookings`)
      .expect(200);
    expect(body).toHaveLength(2);
    expect(body[0]).toMatchObject({
      code: a,
      status: 'confirmed',
      total: 85_000,
      contact: { phone: '0220000000' },
      preparation: { ar: 'صيام 8 ساعات' },
    });
  });

  it('confirms the request when both places answer at the same moment', async () => {
    const { cookie, path, a, b } = await clinic.newBooking();
    const results = await Promise.all([
      clinic.confirm(a, labSlot),
      clinic.confirm(b, scanSlot),
    ]);
    expect(results.map((r) => r.status)).toEqual([204, 204]);
    expect(await clinic.statusOf(cookie, path)).toBe('confirmed');
  });

  it('waits for the place again after a new day is chosen', async () => {
    const { cookie, path, a, b } = await clinic.newBooking();
    await clinic.confirm(a, labSlot).expect(204);
    await clinic.confirm(b, scanSlot).expect(204);
    const newSlot = inDays(6);
    const reschedule = (who: string) =>
      clinic.call(who, 'post', `/bookings/${a}/reschedule`, {
        date: cairoDate(new Date(newSlot)),
      });
    await reschedule(await clinic.patients.signIn()).expect(404);
    await reschedule(cookie).expect(204);
    expect(await clinic.statusOf(cookie, path)).toBe('accepted');
    await clinic.confirm(a, labSlot).expect(400);
    await clinic.confirm(a, newSlot).expect(204);
    expect(await clinic.statusOf(cookie, path)).toBe('confirmed');
  });

  it('offers another place after a decline, and keeps the other visit', async () => {
    const { cookie, path, a, b } = await clinic.newBooking();
    await clinic.confirm(a, labSlot).expect(204);
    await clinic
      .call(clinic.staff, 'post', `/staff/bookings/${b}/decline`, {
        reason: 'الجهاز عطلان',
      })
      .expect(204);
    expect(await clinic.statusOf(cookie, path)).toBe('in_review');

    const sent = await clinic
      .call(
        clinic.staff,
        'post',
        `/ops${path}/offers`,
        clinic.offers([clinic.scanVisit()]),
      )
      .expect(201);
    await clinic
      .call(cookie, 'post', `${path}/offers/${sent.body.offers[0].id}/accept`)
      .expect(204);
    const c = a.replace('A', 'C');
    await clinic.confirm(c, scanSlot).expect(204);
    expect(await clinic.statusOf(cookie, path)).toBe('confirmed');
    const { body } = await clinic.call(cookie, 'get', `${path}/bookings`);
    expect(
      body.map((x: { code: string; status: string }) => [x.code, x.status]),
    ).toEqual([
      [a, 'confirmed'],
      [b, 'declined'],
      [c, 'confirmed'],
    ]);
  });

  it('cancels the request and every open visit', async () => {
    const { cookie, path, a } = await clinic.newBooking();
    await clinic.call(cookie, 'post', `${path}/cancel`).expect(204);
    await clinic.call(cookie, 'post', `${path}/cancel`).expect(204);
    expect(await clinic.statusOf(cookie, path)).toBe('cancelled');
    await clinic.confirm(a, labSlot).expect(409);
  });

  it('takes feedback from the day of the visit, once', async () => {
    const { cookie, path, a, b } = await clinic.newBooking();
    await clinic.confirm(a, labSlot).expect(204);
    await clinic.confirm(b, scanSlot).expect(204);
    const feedback = (body: object) =>
      clinic.call(cookie, 'post', `/bookings/${a}/feedback`, body);
    await feedback({ visited: true, priceMatched: true }).expect(409);
    await clinic
      .call(clinic.staff, 'post', `/staff/bookings/${a}/complete`)
      .expect(409);

    await test
      .model(Booking)
      .updateMany(
        { code: { $in: [a, b] } },
        { 'visit.slotAt': new Date(Date.now() - 1000) },
      );
    await feedback({ visited: true }).expect(400);
    await feedback({ visited: true, priceMatched: false }).expect(204);
    await feedback({ visited: true, priceMatched: true }).expect(409);
    await clinic
      .call(clinic.staff, 'post', `/staff/bookings/${a}/complete`)
      .expect(204);
    expect(await clinic.statusOf(cookie, path)).toBe('confirmed');
    await clinic
      .call(clinic.staff, 'post', `/staff/bookings/${b}/complete`)
      .expect(204);
    expect(await clinic.statusOf(cookie, path)).toBe('completed');
  });

  it('records who moved a request at every step', async () => {
    const { path, a, b } = await clinic.newBooking();
    await clinic.confirm(a, labSlot).expect(204);
    await clinic.confirm(b, scanSlot).expect(204);
    const number = path.replace('/requests/YC-', '');
    const booking = await test
      .model(Booking)
      .findOne({ code: `${number}-A` })
      .orFail();
    const requestId: Types.ObjectId = booking.requestId;
    const events = await test
      .model(StatusEvent)
      .find({ requestId })
      .sort({ at: 1 });
    expect(events.map((event) => event.to)).toEqual([
      'submitted',
      'quoted',
      'accepted',
      'accepted',
      'confirmed',
    ]);
    expect(await test.model(Quote).countDocuments({ requestId })).toBe(1);
  });
});
