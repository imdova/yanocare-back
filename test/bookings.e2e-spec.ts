import type { Types } from 'mongoose';
import { Area } from '../src/areas/area.schema.js';
import { User } from '../src/auth/user.schema.js';
import { Booking } from '../src/bookings/booking.schema.js';
import { StatusEvent } from '../src/lab-scan-requests/status-event.schema.js';
import { Quote } from '../src/offers/quote.schema.js';
import { Branch } from '../src/providers/branch.schema.js';
import { Provider } from '../src/providers/provider.schema.js';
import { cairoDate } from '../src/shared/cairo-date.js';
import { Patients, requestForm } from './patient.js';
import { startTestApp, type TestApp } from './test-app.js';

const day = 24 * 60 * 60 * 1000;
const inDays = (days: number) =>
  new Date(Date.now() + days * day).toISOString();
const labSlot = inDays(2);
const scanSlot = inDays(3);

describe('Offers and bookings (e2e)', () => {
  let test: TestApp;
  let patients: Patients;
  let staff: string;
  let lab: string;
  let scans: string;
  let unverified: string;

  const call = (
    cookie: string,
    method: 'get' | 'post' | 'put',
    path: string,
    body?: object,
  ) => test.http()[method](`/api/v1${path}`).set('Cookie', cookie).send(body);

  async function addBranch(type: 'lab' | 'scan_centre', verified = true) {
    const area = await test.model(Area).findOne({ slug: 'maadi' }).orFail();
    const provider = await test
      .model(Provider)
      .create({ nameAr: 'مكان تجريبي', nameEn: 'Test place', type });
    const branch = await test.model(Branch).create({
      providerId: provider._id,
      areaId: area._id,
      nameAr: 'المعادي',
      nameEn: 'Maadi',
      addressAr: 'شارع 9',
      addressEn: 'Street 9',
      latitude: 29.96,
      longitude: 31.25,
      phone: '0220000000',
      verified,
    });
    return branch._id.toString();
  }

  const labVisit = (changes: object = {}) => ({
    branchId: lab,
    slotAt: labSlot,
    lines: [
      { slug: 'cbc', price: 20_000 },
      { slug: 'vitamin-d', price: 65_000 },
    ],
    preparation: { ar: 'صيام 8 ساعات' },
    ...changes,
  });
  const scanVisit = (changes: object = {}) => ({
    branchId: scans,
    slotAt: scanSlot,
    lines: [{ slug: 'knee-mri', side: 'right', price: 190_000 }],
    exclusions: { ar: 'الصبغة' },
    ...changes,
  });
  const offers = (visits: object[] = [labVisit(), scanVisit()]) => ({
    expiresAt: inDays(1),
    offers: [{ distanceKm: 1.2, visits }],
  });

  async function newRequest(changes: object = {}) {
    const mobile = patients.newMobile();
    const cookie = await patients.signIn(mobile);
    const { body } = await patients
      .submit(cookie, requestForm(changes))
      .expect(201);
    return { cookie, mobile, reference: body.reference as string };
  }

  async function newBooking() {
    const patient = await newRequest();
    const path = `/requests/${patient.reference}`;
    const sent = await call(staff, 'post', `/ops${path}/offers`, offers());
    const offerId = sent.body.offers[0].id as string;
    await call(
      patient.cookie,
      'post',
      `${path}/offers/${offerId}/accept`,
    ).expect(204);
    const number = patient.reference.replace('YC-', '');
    return { ...patient, path, offerId, a: `${number}-A`, b: `${number}-B` };
  }

  const confirm = (code: string, slotAt: string) =>
    call(staff, 'post', `/ops/bookings/${code}/confirm`, { slotAt });
  const statusOf = async (cookie: string, path: string) =>
    (await call(cookie, 'get', path).expect(200)).body.status;

  beforeAll(async () => {
    test = await startTestApp('bookings');
    patients = new Patients(test);
    const mobile = patients.newMobile();
    staff = await patients.signIn(mobile);
    await test.model(User).updateOne({ mobile }, { roles: ['operations'] });
    lab = await addBranch('lab');
    scans = await addBranch('scan_centre');
    unverified = await addBranch('lab', false);
  });
  afterAll(() => test.close());

  it('closes the operations routes to patients', async () => {
    const { cookie, reference } = await newRequest();
    const { body } = await call(
      cookie,
      'post',
      `/ops/requests/${reference}/offers`,
      offers(),
    ).expect(403);
    expect(body.error.code).toBe('not_allowed');
  });

  it('asks one question and takes the answer once', async () => {
    const { cookie, mobile, reference } = await newRequest();
    const path = `/requests/${reference}`;
    await call(staff, 'post', `/ops${path}/question`, {
      question: { ar: 'هل السطر ده فيتامين د؟' },
    }).expect(204);
    expect(test.sms.last.get(mobile)).toContain(`/account${path}`);
    expect(test.sms.last.get(mobile)).not.toContain('فيتامين');

    const { body } = await call(cookie, 'get', path);
    expect(body).toMatchObject({
      status: 'needs_answer',
      question: { ar: 'هل السطر ده فيتامين د؟' },
    });
    const answer = () =>
      call(cookie, 'post', `${path}/answer`, { answer: 'yes' });
    await answer().expect(204);
    await answer().expect(409);
    expect(await statusOf(cookie, path)).toBe('in_review');
  });

  it('shows offers with totals, and never a missing item as complete', async () => {
    const { cookie, reference } = await newRequest();
    const path = `/requests/${reference}/offers`;
    await call(cookie, 'get', path).expect(404);
    await call(
      staff,
      'post',
      `/ops${path}`,
      offers([
        labVisit({
          lines: [
            { slug: 'cbc', price: 18_000 },
            { slug: 'vitamin-d', price: null },
          ],
        }),
        scanVisit(),
      ]),
    ).expect(201);
    const { body } = await call(cookie, 'get', path).expect(200);
    expect(body.offers[0]).toMatchObject({
      total: 208_000,
      availableItems: 2,
      itemCount: 3,
      tags: ['nearest', 'cheapest', 'earliest'],
    });
    expect(JSON.stringify(body)).not.toContain('0220000000');
    await call(await patients.signIn(), 'get', path).expect(404);
  });

  it('refuses offers that are incomplete, misplaced or unverified', async () => {
    const { reference } = await newRequest();
    const bad: [object[], string][] = [
      [[labVisit()], 'offer_items_mismatch'],
      [[labVisit({ branchId: scans }), scanVisit()], 'offer_items_mismatch'],
      [[labVisit({ branchId: unverified }), scanVisit()], 'branch_not_found'],
      [[labVisit({ slotAt: inDays(-1) }), scanVisit()], 'slot_invalid'],
      [
        [labVisit({ homeCollectionFee: 5_000 }), scanVisit()],
        'offer_items_mismatch',
      ],
    ];
    for (const [visits, code] of bad) {
      const { body } = await call(
        staff,
        'post',
        `/ops/requests/${reference}/offers`,
        offers(visits),
      );
      expect(body.error.code).toBe(code);
    }
  });

  it('adds the home collection fee to the total', async () => {
    const { cookie, reference } = await newRequest({
      homeCollection: true,
      items: [{ slug: 'cbc' }],
    });
    const path = `/requests/${reference}/offers`;
    const visit = labVisit({
      lines: [{ slug: 'cbc', price: 20_000 }],
      homeCollectionFee: 5_000,
    });
    await call(staff, 'post', `/ops${path}`, offers([visit])).expect(201);
    const { body } = await call(cookie, 'get', path).expect(200);
    expect(body.offers[0].total).toBe(25_000);
  });

  it('keeps old offers when new ones are sent, and only the new ones count', async () => {
    const { cookie, reference } = await newRequest();
    const path = `/requests/${reference}/offers`;
    const first = await call(staff, 'post', `/ops${path}`, offers());
    await call(staff, 'post', `/ops${path}`, offers()).expect(201);
    const { body } = await call(
      cookie,
      'post',
      `${path}/${first.body.offers[0].id}/accept`,
    ).expect(409);
    expect(body.error.code).toBe('request_changed');
  });

  it('lets expired offers be refreshed but not accepted', async () => {
    const { cookie, reference } = await newRequest();
    const path = `/requests/${reference}`;
    const sent = await call(staff, 'post', `/ops${path}/offers`, {
      ...offers(),
      expiresAt: new Date(Date.now() + 700).toISOString(),
    }).expect(201);
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(await statusOf(cookie, path)).toBe('expired');
    const { body } = await call(
      cookie,
      'post',
      `${path}/offers/${sent.body.offers[0].id}/accept`,
    ).expect(409);
    expect(body.error.code).toBe('offers_expired');
    await call(cookie, 'post', `${path}/offers/refresh`).expect(204);
    expect(await statusOf(cookie, path)).toBe('in_review');
  });

  it('books once when the same offer is chosen twice at the same moment', async () => {
    const { cookie, reference } = await newRequest();
    const path = `/requests/${reference}/offers`;
    const sent = await call(staff, 'post', `/ops${path}`, offers());
    const accept = () =>
      call(cookie, 'post', `${path}/${sent.body.offers[0].id}/accept`);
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
    const { cookie, mobile, path, a, b } = await newBooking();
    expect(await statusOf(cookie, path)).toBe('accepted');
    const wrongTime = await confirm(a, inDays(5)).expect(400);
    expect(wrongTime.body.error.code).toBe('slot_invalid');
    await confirm(a, labSlot).expect(204);
    expect(await statusOf(cookie, path)).toBe('accepted');
    await confirm(b, scanSlot).expect(204);
    expect(await statusOf(cookie, path)).toBe('confirmed');
    expect(test.sms.last.get(mobile)).toContain('مؤكد');

    const { body } = await call(cookie, 'get', `${path}/bookings`).expect(200);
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
    const { cookie, path, a, b } = await newBooking();
    const results = await Promise.all([
      confirm(a, labSlot),
      confirm(b, scanSlot),
    ]);
    expect(results.map((r) => r.status)).toEqual([204, 204]);
    expect(await statusOf(cookie, path)).toBe('confirmed');
  });

  it('waits for the place again after a new day is chosen', async () => {
    const { cookie, path, a, b } = await newBooking();
    await confirm(a, labSlot).expect(204);
    await confirm(b, scanSlot).expect(204);
    const newSlot = inDays(6);
    const reschedule = (who: string) =>
      call(who, 'post', `/bookings/${a}/reschedule`, {
        date: cairoDate(new Date(newSlot)),
      });
    await reschedule(await patients.signIn()).expect(404);
    await reschedule(cookie).expect(204);
    expect(await statusOf(cookie, path)).toBe('accepted');
    await confirm(a, labSlot).expect(400);
    await confirm(a, newSlot).expect(204);
    expect(await statusOf(cookie, path)).toBe('confirmed');
  });

  it('offers another place after a decline, and keeps the other visit', async () => {
    const { cookie, path, a, b } = await newBooking();
    await confirm(a, labSlot).expect(204);
    await call(staff, 'post', `/ops/bookings/${b}/decline`, {
      reason: 'الجهاز عطلان',
    }).expect(204);
    expect(await statusOf(cookie, path)).toBe('in_review');

    const sent = await call(
      staff,
      'post',
      `/ops${path}/offers`,
      offers([scanVisit()]),
    ).expect(201);
    await call(
      cookie,
      'post',
      `${path}/offers/${sent.body.offers[0].id}/accept`,
    ).expect(204);
    const c = a.replace('A', 'C');
    await confirm(c, scanSlot).expect(204);
    expect(await statusOf(cookie, path)).toBe('confirmed');
    const { body } = await call(cookie, 'get', `${path}/bookings`);
    expect(
      body.map((x: { code: string; status: string }) => [x.code, x.status]),
    ).toEqual([
      [a, 'confirmed'],
      [b, 'declined'],
      [c, 'confirmed'],
    ]);
  });

  it('cancels the request and every open visit', async () => {
    const { cookie, path, a } = await newBooking();
    await call(cookie, 'post', `${path}/cancel`).expect(204);
    await call(cookie, 'post', `${path}/cancel`).expect(204);
    expect(await statusOf(cookie, path)).toBe('cancelled');
    await confirm(a, labSlot).expect(409);
  });

  it('takes feedback from the day of the visit, once', async () => {
    const { cookie, path, a, b } = await newBooking();
    await confirm(a, labSlot).expect(204);
    await confirm(b, scanSlot).expect(204);
    const feedback = (body: object) =>
      call(cookie, 'post', `/bookings/${a}/feedback`, body);
    await feedback({ visited: true, priceMatched: true }).expect(409);
    await call(staff, 'post', `/ops/bookings/${a}/complete`).expect(409);

    await test
      .model(Booking)
      .updateMany(
        { code: { $in: [a, b] } },
        { 'visit.slotAt': new Date(Date.now() - 1000) },
      );
    await feedback({ visited: true }).expect(400);
    await feedback({ visited: true, priceMatched: false }).expect(204);
    await feedback({ visited: true, priceMatched: true }).expect(409);
    await call(staff, 'post', `/ops/bookings/${a}/complete`).expect(204);
    expect(await statusOf(cookie, path)).toBe('confirmed');
    await call(staff, 'post', `/ops/bookings/${b}/complete`).expect(204);
    expect(await statusOf(cookie, path)).toBe('completed');
  });

  it('records who moved a request at every step', async () => {
    const { path, a, b } = await newBooking();
    await confirm(a, labSlot).expect(204);
    await confirm(b, scanSlot).expect(204);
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
