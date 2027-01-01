import { Enquiry } from '../src/enquiries/enquiry.schema.js';
import { Clinic } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Public pages (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;

  const person = { name: 'سارة محمود', mobile: '01098765432', consent: true };
  const partner = {
    kind: 'partner',
    ...person,
    placeName: 'معمل تجريبي',
    placeType: 'lab',
    area: 'maadi',
  };
  const send = (body: object) =>
    test.http().post('/api/v1/enquiries').send(body);

  beforeAll(async () => {
    test = await startTestApp('public-pages');
    clinic = await Clinic.open(test);
  });
  beforeEach(async () => {
    await test.model(Enquiry).deleteMany({});
  });
  afterAll(() => test.close());

  it('lists every test and scan apart', async () => {
    const tests = await test.http().get('/api/v1/catalogue/items?kind=test');
    const scans = await test.http().get('/api/v1/catalogue/items?kind=scan');
    const kinds = (body: { kind: string }[]) => [
      ...new Set(body.map(({ kind }) => kind)),
    ];
    expect(kinds(tests.body)).toEqual(['test']);
    expect(kinds(scans.body)).toEqual(['scan']);
    await test.http().get('/api/v1/catalogue/items?kind=pill').expect(400);
  });

  it('shows verified places only, without their phone or licence', async () => {
    const { body } = await test.http().get('/api/v1/places').expect(200);
    const ids = body.map(({ id }: { id: string }) => id);
    expect(ids.sort()).toEqual([clinic.lab, clinic.scans].sort());
    expect(body[0].area.slug).toBe('maadi');
    expect(JSON.stringify(body)).not.toMatch(/phone|licence/);
    await test.http().get(`/api/v1/places/${clinic.lab}`).expect(200);
    await test.http().get(`/api/v1/places/${clinic.unverified}`).expect(404);
  });

  it('takes messages, and lets staff answer them', async () => {
    await send({ kind: 'contact', ...person, message: 'سؤال عن الحجز' }).expect(
      204,
    );
    await send(partner).expect(204);
    const list = (name: string) =>
      clinic
        .call(clinic.staff, 'get', `/ops/enquiries?list=${name}`)
        .expect(200);
    const open = (await list('open')).body;
    expect(open).toHaveLength(2);
    expect(open[1]).toMatchObject({
      mobile: '+201098765432',
      place: { name: 'معمل تجريبي', type: 'lab' },
    });
    const answer = `/ops/enquiries/${open[0].id}/answered`;
    await clinic.call(clinic.staff, 'post', answer).expect(204);
    await clinic.call(clinic.staff, 'post', answer).expect(204);
    expect((await list('open')).body).toHaveLength(1);
    expect((await list('answered')).body).toHaveLength(1);
  });

  it('names the fields that need correcting', async () => {
    const { body } = await send({ ...partner, placeName: '' }).expect(400);
    expect(body.error.fields).toEqual(['placeName']);
  });

  it('keeps messages private', async () => {
    await test.http().get('/api/v1/ops/enquiries').expect(401);
    const patient = await clinic.patients.signIn();
    await clinic.call(patient, 'get', '/ops/enquiries').expect(403);
  });
});
