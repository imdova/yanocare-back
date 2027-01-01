import { Clinic } from './clinic.js';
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
    body: { tasks: { key: string; count: number; since: string | null }[] },
    key: string,
  ) => body.tasks.find((one) => one.key === key);

  it('counts what waits, and for how long', async () => {
    expect(task(await home(clinic.staff), 'requests')).toEqual({
      key: 'requests',
      count: 0,
      since: null,
    });
    await clinic.newRequest();
    await clinic.newBooking();
    const body = await home(clinic.staff);
    expect(task(body, 'requests')?.count).toBe(1);
    expect(Date.parse(task(body, 'requests')!.since!)).not.toBeNaN();
    // One accepted offer with a lab and a scan centre waits for two answers.
    expect(task(body, 'visits')?.count).toBe(2);
    expect(body.today).toEqual({ newRequests: 2, visits: 0, interests: 0 });
  });

  it('shows each role its own work only', async () => {
    const keys = async (role: 'finance' | 'catalogue' | 'admin') => {
      const { cookie } = await clinic.addStaff(role);
      const { tasks, today } = await home(cookie);
      return [tasks.map(({ key }: { key: string }) => key), today !== null];
    };
    expect(await keys('finance')).toEqual([['disputes'], false]);
    expect(await keys('catalogue')).toEqual([[], false]);
    const [admin, hasToday] = await keys('admin');
    expect(admin).toEqual(
      expect.arrayContaining(['requests', 'disputes', 'branches', 'doctors']),
    );
    expect(hasToday).toBe(true);
  });

  it('is closed to places and patients', async () => {
    const place = await clinic.addStaff('provider', [clinic.lab]);
    await clinic.call(place.cookie, 'get', '/staff/home').expect(403);
    const patient = await clinic.patients.signIn();
    await clinic.call(patient, 'get', '/staff/home').expect(403);
  });
});
