import { AuditLog } from '../src/audit/audit-log.schema.js';
import { Booking } from '../src/bookings/booking.schema.js';
import { Clinic, labSlot } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('The first page of the team (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;

  beforeAll(async () => {
    test = await startTestApp('home');
    clinic = await Clinic.open(test);
  });
  afterAll(() => test.close());

  const home = async (cookie: string) =>
    (await clinic.call(cookie, 'get', '/staff/home').expect(200)).body;
  const task = (
    body: {
      tasks: {
        key: string;
        count: number;
        since: string | null;
        dueAt: string | null;
      }[];
    },
    key: string,
  ) => body.tasks.find((one) => one.key === key);

  it('counts what waits, and for how long', async () => {
    expect(task(await home(clinic.staff), 'requests')).toEqual({
      key: 'requests',
      count: 0,
      since: null,
      dueAt: null,
    });
    await clinic.newRequest();
    await clinic.newBooking();
    const body = await home(clinic.staff);
    expect(task(body, 'requests')?.count).toBe(1);
    const { since, dueAt } = task(body, 'requests')!;
    // An hour and a half, until the team changes it.
    expect(Date.parse(dueAt!) - Date.parse(since!)).toBe(90 * 60_000);
    // One accepted offer with a lab and a scan centre waits for two answers.
    expect(task(body, 'visits')?.count).toBe(2);
    expect(body.operations.visits).toEqual([]);
    expect(body.operations.week).toMatchObject({
      requests: 2,
      offered: 1,
      confirmed: 0,
    });
    // Operations staff do not see who did what.
    expect(body.activity).toBeNull();
    const { body: counts } = await clinic.call(
      clinic.staff,
      'get',
      '/staff/home/tasks',
    );
    expect(counts).toEqual(body.tasks);
  });

  it('shows each role its own work only', async () => {
    const keys = async (role: 'finance' | 'catalogue' | 'admin') => {
      const { cookie } = await clinic.addStaff(role);
      const { tasks, operations } = await home(cookie);
      return [
        tasks.map(({ key }: { key: string }) => key),
        operations !== null,
      ];
    };
    expect(await keys('finance')).toEqual([['disputes'], false]);
    expect(await keys('catalogue')).toEqual([[], false]);
    const [admin, seesOperations] = await keys('admin');
    expect(admin).toEqual(
      expect.arrayContaining(['requests', 'disputes', 'branches', 'doctors']),
    );
    expect(seesOperations).toBe(true);
  });

  it('points at the oldest request, and lists the visits of today', async () => {
    const { oldest } = (await home(clinic.staff)).operations;
    expect(oldest).toMatchObject({
      reference: expect.stringMatching(/^YC-\d{6}$/),
      itemCount: expect.any(Number),
      area: { ar: 'المعادي', en: 'Maadi' },
    });

    const { a, mobile } = await clinic.newBooking();
    await clinic.confirm(a, labSlot).expect(204);
    await test
      .model(Booking)
      .updateOne({ code: a }, { 'visit.slotAt': new Date() });
    const body = await home(clinic.staff);
    expect(body.operations.visits).toEqual([
      {
        code: a,
        at: expect.any(String),
        place: { ar: 'مكان تجريبي · المعادي', en: 'Test place · Maadi' },
        kind: 'lab',
        state: 'confirmed',
      },
    ]);
    expect(JSON.stringify(body)).not.toContain(mobile.slice(-8));
  });

  it('tells administrators what happened, without naming patients', async () => {
    const admin = await clinic.addStaff('admin');
    const { reference } = await clinic.newRequest();
    const { activity } = await home(admin.cookie);
    expect(activity[0]).toMatchObject({
      by: 'patient',
      name: null,
      action: 'request_submitted',
      reference,
    });
    expect(activity).toHaveLength(6);
  });

  it('finds work by number or mobile, and logs a search by mobile', async () => {
    const find = (text: string, cookie = clinic.staff) =>
      clinic.call(cookie, 'post', '/staff/search', { text });
    const { reference, mobile } = await clinic.newRequest();
    for (const text of [reference, reference.slice(3), mobile]) {
      const { body } = await find(text).expect(200);
      expect(body).toEqual([
        { kind: 'request', reference, sentAt: expect.any(String) },
      ]);
    }
    expect(
      await test.model(AuditLog).countDocuments({ action: 'patient_searched' }),
    ).toBe(1);
    expect((await find('01099999999').expect(200)).body).toEqual([]);
    await find('سارة').expect(400);
    const finance = await clinic.addStaff('finance');
    await find(reference, finance.cookie).expect(403);
  });

  it('is closed to places and patients', async () => {
    const place = await clinic.addStaff('provider', [clinic.lab]);
    await clinic.call(place.cookie, 'get', '/staff/home').expect(403);
    const patient = await clinic.patients.signIn();
    await clinic.call(patient, 'get', '/staff/home').expect(403);
  });
});
