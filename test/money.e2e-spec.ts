import { randomUUID } from 'node:crypto';
import { Booking } from '../src/bookings/booking.schema.js';
import { cairoDate } from '../src/shared/cairo-date.js';
import { Clinic, labSlot, scanSlot } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

type Count = { id: string; completed: number };

describe('Commission, disputes and reports (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let finance: string;
  let labProvider: string;
  const month = cairoDate(new Date()).slice(0, 7);

  const get = async (path: string, cookie = finance) =>
    (await clinic.call(cookie, 'get', path).expect(200)).body;
  const account = (of = month) =>
    get(`/finance/accounts/${labProvider}?month=${of}`);
  const lineOf = async (code: string) =>
    (await account()).lines.find(
      (line: { code: string }) => line.code === code,
    );
  const setRate = (rate: number) =>
    clinic
      .call(finance, 'put', `/finance/contracts/${labProvider}`, { rate })
      .expect(204);

  /** Both visits confirmed, and their day has come. */
  async function visitDay() {
    const booking = await clinic.newBooking();
    await clinic.confirm(booking.a, labSlot).expect(204);
    await clinic.confirm(booking.b, scanSlot).expect(204);
    await test
      .model(Booking)
      .updateMany(
        { code: { $in: [booking.a, booking.b] } },
        { 'visit.slotAt': new Date(Date.now() - 1000) },
      );
    const finish = (outcome: string, code = booking.a) =>
      clinic
        .call(clinic.staff, 'post', `/staff/bookings/${code}/${outcome}`)
        .expect(204);
    const say = (action: string, body: object) =>
      clinic.call(
        booking.cookie,
        'post',
        `/bookings/${booking.a}/${action}`,
        body,
      );
    return { ...booking, finish, say };
  }

  beforeAll(async () => {
    test = await startTestApp('money');
    clinic = await Clinic.open(test);
    finance = (await clinic.addStaff('finance')).cookie;
    const branches = await clinic.call(
      (await clinic.addStaff('admin')).cookie,
      'get',
      '/admin/branches',
    );
    labProvider = branches.body.find(
      ({ id }: { id: string }) => id === clinic.lab,
    ).providerId;
  });
  afterAll(() => test.close());

  it('charges completed visits only, at the rate when accepted', async () => {
    const early = await visitDay();
    await early.finish('complete');
    // 200 + 650 pounds, and no contract yet.
    expect(await lineOf(early.a)).toMatchObject({
      baseAmount: 85_000,
      amount: null,
    });
    await setRate(1000);
    expect((await lineOf(early.a)).amount).toBe(8_500);

    const accepted = await visitDay();
    await setRate(2000);
    await accepted.finish('complete');
    expect(await lineOf(accepted.a)).toMatchObject({
      rate: 1000,
      amount: 8_500,
      status: 'due',
    });

    const absent = await visitDay();
    await absent.finish('no-show');
    expect(await lineOf(absent.a)).toBeUndefined();
  });

  it('pauses a line while the price is disputed', async () => {
    const visit = await visitDay();
    await visit.say('feedback', { visited: true, priceMatched: false });
    await visit.finish('complete');
    expect((await lineOf(visit.a)).status).toBe('paused');
    const disputes = await get('/finance/disputes');
    const dispute = disputes.find((d: { code: string }) => d.code === visit.a);
    expect(dispute).toMatchObject({
      reason: 'price',
      agreedAmount: 85_000,
      rate: 2000,
      resolved: null,
    });
    const resolve = () =>
      clinic.call(finance, 'post', `/finance/disputes/${dispute.id}/resolve`, {
        paidAmount: 100_000,
        note: 'المعمل أكد المبلغ',
      });
    await resolve().expect(204);
    await resolve().expect(409);
    const settled = await get('/finance/disputes?list=resolved');
    expect(settled[0]).toMatchObject({
      code: visit.a,
      resolved: { paidAmount: 100_000, note: 'المعمل أكد المبلغ' },
    });
    expect(await lineOf(visit.a)).toMatchObject({
      status: 'due',
      baseAmount: 100_000,
    });
  });

  it('opens a dispute when the place says nobody came', async () => {
    const visit = await visitDay();
    await visit.finish('no-show');
    await visit
      .say('feedback', { visited: true, priceMatched: true })
      .expect(204);
    const disputes = await get('/finance/disputes');
    expect(
      disputes.find((d: { code: string }) => d.code === visit.a).reason,
    ).toBe('visited');
  });

  it('takes one review, for a completed visit only', async () => {
    const visit = await visitDay();
    const review = { rating: 4, comment: 'استقبال سريع' };
    await visit.say('review', review).expect(409);
    await visit.finish('complete');
    await visit.say('review', { rating: 6 }).expect(400);
    await visit.say('review', review).expect(204);
    await visit.say('review', review).expect(409);
  });

  it('reports how far requests went', async () => {
    const report = await get('/reports?days=7');
    expect(report.total.requests).toBeGreaterThanOrEqual(6);
    expect(report.total.covered).toBe(report.total.requests);
    expect(report.areas[0].area.en).toBe('Maadi');
    expect(report.total.priceMatched).toBeLessThan(report.total.priceAnswers);

    const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
    expect(sum(Object.values(report.stages))).toBe(report.total.requests);
    expect(report.bars).toHaveLength(7);
    expect(report.bars.at(-1).requests).toBe(report.total.requests);
    expect(sum(report.bars.map((bar: Count) => bar.completed))).toBe(
      report.total.completed,
    );
    expect(report.previous).toMatchObject({
      requests: 0,
      typicalMinutes: null,
    });
    expect(report.pilot.requests).toBe(report.total.requests);
    const lab = report.places.find(({ id }: Count) => id === labProvider);
    expect(lab).toMatchObject({ type: 'lab', waiting: 0, declined: 0 });
    expect(lab.agreed).toBe(lab.asked);
    expect(lab.absent).toBe(2);
    expect(lab.typicalMinutes).toBe(0);
    expect(report.services[0]).toMatchObject({
      service: 'labs',
      received: report.total.requests,
    });
    expect(JSON.stringify(report)).not.toContain('مريض');
    await clinic.call(finance, 'get', '/reports?days=8').expect(400);
  });

  it('follows what a place paid and still owes', async () => {
    const path = `/finance/accounts/${labProvider}`;
    const today = cairoDate(new Date());
    const before = await account();
    const add = (body: object) =>
      clinic.call(finance, 'post', `${path}/entries`, {
        submissionId: randomUUID(),
        day: today,
        ...body,
      });
    const payment = {
      kind: 'payment',
      submissionId: randomUUID(),
      amount: 20_000,
      method: 'instapay',
      reference: 'IP-7781',
    };
    await add(payment).expect(204);
    await add(payment).expect(204);
    await add({ ...payment, day: '2099-01-01' }).expect(400);
    await add({ kind: 'credit', amount: 500 }).expect(400);
    await add({ kind: 'credit', amount: 500, note: 'خصم متفق عليه' }).expect(
      204,
    );
    const after = await account();
    expect(after).toMatchObject({
      paid: 20_000,
      adjustments: -500,
      balance: before.balance - 20_500,
    });
    expect(after.entries).toHaveLength(2);

    // The next month starts with what was left.
    const next = `${Number(month.slice(0, 4)) + 1}-01`;
    expect(await account(next)).toMatchObject({
      opening: after.balance,
      balance: after.balance,
      overdue: Math.max(0, after.balance),
    });

    const undo = () =>
      clinic.call(
        finance,
        'post',
        `/finance/entries/${after.entries[0].id}/void`,
        { reason: 'اتسجلت مرتين' },
      );
    await undo().expect(204);
    await undo().expect(409);
    const fixed = await account();
    expect(fixed.paid).toBe(0);
    expect(fixed.entries[0].voided.reason).toBe('اتسجلت مرتين');

    const rows = await get(`/finance/accounts?month=${month}`);
    expect(
      rows.find(({ id }: { id: string }) => id === labProvider).balance,
    ).toBe(fixed.balance);
    await clinic
      .call(finance, 'get', `${path}/file?month=${month}`)
      .expect('Content-Type', /spreadsheetml/)
      .expect(200);
  });

  it('keeps money away from operations and patients', async () => {
    for (const cookie of [clinic.staff, await clinic.patients.signIn()]) {
      await clinic
        .call(cookie, 'get', `/finance/accounts?month=${month}`)
        .expect(403);
    }
  });
});
