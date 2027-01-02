import { addDays, cairoDate } from '../src/shared/cairo-date.js';
import { Clinic } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('The file of a doctor (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let admin: string;
  let branchId: string;
  const slug = 'sara-mansour';
  const pdf = Buffer.from('%PDF-1.7 a licence');
  const today = cairoDate(new Date());
  const doctor = {
    name: { ar: 'د. سارة منصور', en: 'Dr. Sara Mansour' },
    specialty: 'internal',
    rank: 'consultant',
    gender: 'female',
    about: { ar: '', en: '' },
    languages: ['ar'],
    licenceNumber: '555',
  };
  const schedule = {
    fees: { clinic: 35_000 },
    followUpDays: 14,
    insurers: [],
    hours: [{ day: 0, from: '10:00', to: '14:00' }],
    minutesPerVisit: 30,
    daysOff: [],
    homeAreas: [],
  };

  const call = (method: 'get' | 'put', path: string, body?: object) =>
    clinic.call(admin, method, `/admin${path}`, body);
  const save = (changes: object = {}) =>
    call('put', `/doctors/${slug}`, { ...doctor, ...changes }).expect(204);
  const verify = (verified: boolean) =>
    call('put', `/doctors/${slug}/verified`, { verified });
  const file = async () =>
    (await call('get', `/doctor-files/${slug}`).expect(200)).body;
  const missing = async () =>
    (await file()).steps
      .filter(({ done }: { done: boolean }) => !done)
      .map(({ key }: { key: string }) => key);
  const upload = (name: string, content = pdf) =>
    test
      .http()
      .post(`/api/v1/admin/doctor-files/${slug}/licence`)
      .set('Cookie', admin)
      .attach('file', content, name);
  const shown = async () =>
    (await test.http().get('/api/v1/doctors').expect(200)).body.length;

  beforeAll(async () => {
    test = await startTestApp('doctor_files');
    clinic = await Clinic.open(test);
    admin = (await clinic.addStaff('admin')).cookie;
    branchId = await clinic.addBranch('clinic');
    await call('put', '/service-states/doctor-visit', {
      state: 'pilot',
    }).expect(204);
    await save();
  });
  afterAll(() => test.close());

  it('hides a doctor until the licence is there', async () => {
    expect(await missing()).toEqual(['licence', 'clinic', 'hours']);
    expect((await file()).state).toBe('review');
    const refused = await verify(true).expect(409);
    expect(refused.body.error.code).toBe('doctor_licence_incomplete');

    await upload('ترخيص.pdf').expect(204);
    await save({ licenceEndsOn: addDays(today, -1) });
    await verify(true).expect(409);
    await save({ licenceEndsOn: today });
    await verify(true).expect(204);
    expect(await file()).toMatchObject({
      state: 'open',
      licenceEndsOn: today,
      licencePaper: { name: 'ترخيص.pdf' },
    });
  });

  it('keeps the licence private, and takes only photos and PDF files', async () => {
    const path = `/admin/doctor-files/${slug}/licence`;
    const opened = await clinic.call(admin, 'get', path).expect(200);
    expect(opened.headers['content-type']).toContain('application/pdf');
    for (const role of ['operations', 'provider'] as const) {
      const branches = role === 'provider' ? [branchId] : [];
      const { cookie } = await clinic.addStaff(role, branches);
      await clinic.call(cookie, 'get', path).expect(403);
      await clinic.call(cookie, 'get', '/admin/doctor-files').expect(403);
    }
    // Operations choose who answered a question, by name only.
    const names = await clinic
      .call(clinic.staff, 'get', '/admin/doctors')
      .expect(200);
    expect(names.body).toMatchObject([{ slug, specialty: { ar: 'باطنة' } }]);
    expect(JSON.stringify(names.body)).not.toContain(doctor.licenceNumber);
    await test.http().get(`/api/v1${path}`).expect(401);
    await upload('a.html', Buffer.from('<script></script>')).expect(400);
  });

  it('stops and starts the work at one clinic', async () => {
    const path = `/doctors/${slug}/clinics/${branchId}`;
    const setActive = (active: boolean) =>
      call('put', `${path}/active`, { active });
    await setActive(false).expect(404);
    await call('put', path, schedule).expect(204);
    expect(await missing()).toEqual([]);
    expect(await shown()).toBe(1);

    await setActive(false).expect(204);
    // Correcting the hours does not bring the doctor back.
    await call('put', path, { ...schedule, minutesPerVisit: 20 }).expect(204);
    const stopped = await file();
    expect(stopped.clinics).toMatchObject([
      { branchId, active: false, minutesPerVisit: 20, upcoming: 0 },
    ]);
    expect(await shown()).toBe(0);
    expect((await call('get', '/doctor-files').expect(200)).body).toMatchObject(
      [{ slug, state: 'open', clinics: [], rating: null }],
    );
    await setActive(true).expect(204);
    expect(await shown()).toBe(1);
  });

  it('asks for a new check after a new number, and says who did what', async () => {
    await verify(false).expect(204);
    expect((await file()).state).toBe('closed');
    await verify(true).expect(204);
    // The date was not sent, so it stays.
    await save({ licenceNumber: '777' });
    const changed = await file();
    expect(changed).toMatchObject({ state: 'review', licenceEndsOn: today });
    expect(await shown()).toBe(0);
    const actions = changed.changes.map(
      ({ action }: { action: string }) => action,
    );
    expect(actions.slice(0, 3)).toEqual([
      'doctor_changed',
      'doctor_opened',
      'doctor_closed',
    ]);
  });
});
