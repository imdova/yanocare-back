import { Clinic } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Settings of the platform (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let admin: string;

  beforeAll(async () => {
    test = await startTestApp('settings');
    clinic = await Clinic.open(test);
    admin = (await clinic.addStaff('admin')).cookie;
  });
  afterAll(() => test.close());

  const get = async (path: string) =>
    (await clinic.call(admin, 'get', `/admin${path}`).expect(200)).body;
  const waiting = async () =>
    (await clinic.call(clinic.staff, 'get', '/ops/requests').expect(200)).body
      .requests[0];

  it('says what is ready before something opens', async () => {
    await clinic.newRequest();
    const { services, areas, messages } = await get('/overview');
    const of = (slug: string) =>
      services.find((service: { slug: string }) => service.slug === slug);
    // The lab without a checked licence does not count.
    expect(of('lab-tests')).toMatchObject({ ready: 1, readyAre: 'places' });
    expect(of('doctor-visit')).toMatchObject({ ready: 0, readyAre: 'doctors' });
    expect(of('surgeries')).toMatchObject({ ready: null, readyAre: null });
    const maadi = areas.find(({ slug }: { slug: string }) => slug === 'maadi');
    expect(maadi).toMatchObject({ active: true, openPlaces: 2 });
    const open = areas.map(
      (area: { openRequests: number }) => area.openRequests,
    );
    expect(Math.max(...open)).toBe(1);
    expect(messages).toMatchObject({ email: expect.any(String) });
  });

  it('counts only the working hours of the team', async () => {
    const before = await waiting();
    const length = Date.parse(before.dueAt) - Date.parse(before.statusSince);
    expect(length).toBe(90 * 60_000);

    const { limits } = await get('/team-rules');
    const changed = Object.fromEntries(
      limits.map(({ kind, amount }: { kind: string; amount: number }) => [
        kind,
        kind === 'request' ? 3 : amount,
      ]),
    );
    const save = (path: string, body: object) =>
      clinic.call(admin, 'put', `/admin/team-rules/${path}`, body);
    await save('limits', changed).expect(204);
    const after = await waiting();
    expect(Date.parse(after.dueAt) - Date.parse(after.statusSince)).toBe(
      2 * length,
    );
    await save('limits', { ...changed, request: 0 }).expect(400);

    // One hour a day, so three hours need three days of work.
    const hours = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
      day,
      from: '12:00',
      to: '13:00',
    }));
    const daysOff = [{ date: '2030-01-07', name: 'عيد الميلاد' }];
    await save('hours', { hours, daysOff }).expect(204);
    const slow = await waiting();
    expect(
      Date.parse(slow.dueAt) - Date.parse(slow.statusSince),
    ).toBeGreaterThan(48 * 60 * 60_000);
    expect(await get('/team-rules')).toMatchObject({ hours, daysOff });
    await save('hours', {
      hours: [{ day: 1, from: '17:00', to: '09:00' }],
      daysOff: [],
    }).expect(400);
  });

  it('tells who did what in words, without a patient', async () => {
    await clinic
      .call(admin, 'put', '/admin/service-states/scans', {
        area: 'maadi',
        state: 'pilot',
      })
      .expect(204);
    const log = await get('/audit?group=settings');
    expect(log.entries[0]).toMatchObject({
      action: 'service_changed',
      to: 'pilot',
      by: 'team',
    });
    expect(log.entries[0].about.en).toContain('Maadi');
    expect(log.entries[1]).toMatchObject({
      action: 'rules_changed',
      to: 'hours',
    });
    expect(log.hasMore).toBe(false);
    expect((await get('/audit?group=private')).entries).toEqual([]);

    const [{ id }] = log.people;
    expect((await get(`/audit?by=${id}`)).entries).toHaveLength(
      (await get('/audit')).entries.length,
    );
    const before = log.entries[0].at;
    const older = await get(`/audit?group=settings&before=${before}`);
    expect(older.entries[0].action).toBe('rules_changed');
  });

  it('is for administrators', async () => {
    for (const path of ['overview', 'team-rules', 'audit']) {
      await clinic.call(clinic.staff, 'get', `/admin/${path}`).expect(403);
    }
  });
});
