import { Booking } from '../src/bookings/booking.schema.js';
import { Clinic, inDays, labSlot, scanSlot } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('The board of visits (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;

  beforeAll(async () => {
    test = await startTestApp('board');
    clinic = await Clinic.open(test);
  });
  afterAll(() => test.close());

  const list = async (view = 'place') =>
    (
      await clinic
        .call(clinic.staff, 'get', `/ops/visits?view=${view}`)
        .expect(200)
    ).body;
  const details = async (code: string) =>
    (await clinic.call(clinic.staff, 'get', `/ops/visits/${code}`).expect(200))
      .body;
  const codes = ({ visits }: { visits: { code: string }[] }) =>
    visits.map(({ code }) => code);

  it('moves a visit between the views as people answer', async () => {
    const { a, b, cookie, mobile } = await clinic.newBooking();
    const waiting = await list();
    expect(codes(waiting).sort()).toEqual([a, b]);
    expect(waiting.visits[0]).toMatchObject({
      kind: expect.stringMatching(/lab|scan_centre/),
      status: 'awaiting',
      provider: { ar: 'مكان تجريبي' },
      phone: '0220000000',
    });
    // The list shows places. The patient is one step further.
    expect(JSON.stringify(waiting)).not.toContain(mobile.slice(-8));

    const other = inDays(4);
    await clinic
      .call(clinic.staff, 'post', `/staff/bookings/${b}/propose`, {
        slotAt: other,
      })
      .expect(204);
    expect(codes(await list('patient'))).toEqual([b]);
    await clinic
      .call(cookie, 'post', `/bookings/${b}/accept-time`, { slotAt: other })
      .expect(204);
    await clinic.confirm(a, labSlot).expect(204);
    const upcoming = await list('upcoming');
    expect(codes(upcoming)).toEqual([a, b]);
    expect(upcoming.counts).toMatchObject({
      place: 0,
      patient: 0,
      upcoming: 2,
    });

    const { steps, patient, lines, total } = await details(b);
    expect(steps.map(({ kind }: { kind: string }) => kind)).toEqual([
      'booked',
      'proposed',
      'accepted_time',
    ]);
    expect(steps[0]).toMatchObject({ by: 'patient', name: null });
    expect(steps[1]).toMatchObject({
      by: 'team',
      name: expect.stringContaining('@'),
    });
    expect(patient.mobile).toBe(mobile);
    expect(lines).toHaveLength(1);
    expect(total).toBe(190_000);
  });

  it('keeps an earlier visit open until someone says how it went', async () => {
    const { a } = await clinic.newBooking();
    await clinic.confirm(a, labSlot).expect(204);
    await test
      .model(Booking)
      .updateOne({ code: a }, { 'visit.slotAt': inDays(-2) });
    expect(codes(await list('today'))).toEqual([a]);
    await clinic
      .call(clinic.staff, 'post', `/staff/bookings/${a}/no-show`)
      .expect(204);
    expect(codes(await list('today'))).toEqual([]);
    expect(codes(await list('done'))).toEqual([a]);
  });

  it('keeps why a place declined', async () => {
    const { b } = await clinic.newBooking();
    await clinic.confirm(b, scanSlot).expect(204);
    await clinic
      .call(clinic.staff, 'post', `/staff/bookings/${b}/decline`, {
        reason: 'الجهاز عطلان',
      })
      .expect(204);
    const { steps } = await details(b);
    expect(steps.at(-1)).toMatchObject({
      kind: 'declined',
      note: 'الجهاز عطلان',
    });
  });

  it('is closed to places, finance and unknown codes', async () => {
    const place = await clinic.addStaff('provider', [clinic.lab]);
    const finance = await clinic.addStaff('finance');
    for (const { cookie } of [place, finance]) {
      await clinic.call(cookie, 'get', '/ops/visits').expect(403);
    }
    await clinic.call(clinic.staff, 'get', '/ops/visits/999999-Z').expect(404);
  });

  it('shows the name that someone in the team wrote', async () => {
    await clinic
      .call(clinic.staff, 'put', '/auth/staff/name', { name: 'منى السيد' })
      .expect(204);
    const { body } = await clinic.call(clinic.staff, 'get', '/auth/me');
    expect(body.name).toBe('منى السيد');
    const patient = await clinic.patients.signIn();
    await clinic
      .call(patient, 'put', '/auth/staff/name', { name: 'مريض' })
      .expect(403);
  });
});
