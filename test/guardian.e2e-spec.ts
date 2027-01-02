import { Consent } from '../src/lab-scan-requests/consent.schema.js';
import { Clinic } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('A request for someone under 18 (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let lab: string;

  beforeAll(async () => {
    test = await startTestApp('guardian');
    clinic = await Clinic.open(test);
    lab = (await clinic.addStaff('provider', [clinic.lab])).cookie;
  });
  afterAll(() => test.close());

  const bookFor = (isMinor: boolean) =>
    clinic.newBooking({
      patient: { relation: 'family', name: 'كريم', isMinor },
    });
  const get = async (cookie: string, path: string) =>
    (await clinic.call(cookie, 'get', path).expect(200)).body;
  const atLab = async (code: string) =>
    (await get(lab, '/staff/bookings')).bookings.find(
      (booking: { code: string }) => booking.code === code,
    );

  it('keeps that the guardian agreed, and tells who works on it', async () => {
    const { cookie, reference, a } = await bookFor(true);
    expect(
      await test
        .model(Consent)
        .countDocuments({ textVersion: /^health-guardian-/ }),
    ).toBe(1);
    const file = await get(clinic.staff, `/ops/requests/${reference}`);
    expect(file.patient).toMatchObject({ name: 'كريم', isMinor: true });
    const visit = await get(clinic.staff, `/ops/visits/${a}`);
    expect(visit.patient.isMinor).toBe(true);
    // The lab knows the age group before it agrees, but not the name.
    expect(await atLab(a)).toMatchObject({ isMinor: true, patientName: null });
    const [consent] = await get(cookie, '/account/consents');
    expect(consent.asGuardian).toBe(true);
  });

  it('does not mix up an adult relative with the same name', async () => {
    const { cookie, a } = await bookFor(false);
    expect((await atLab(a)).isMinor).toBe(false);
    const [consent] = await get(cookie, '/account/consents');
    expect(consent.asGuardian).toBe(false);
  });
});
