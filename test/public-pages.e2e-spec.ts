import { Enquiry } from '../src/enquiries/enquiry.schema.js';
import { addDays, cairoDate } from '../src/shared/cairo-date.js';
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
  const listed = async (turn: string) =>
    (
      await clinic
        .call(clinic.staff, 'get', `/ops/enquiries?turn=${turn}`)
        .expect(200)
    ).body.messages;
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
    expect(await listed('contact')).toHaveLength(1);
    const [place] = await listed('partner');
    expect(place).toMatchObject({
      mobile: '+201098765432',
      place: { name: 'معمل تجريبي', type: 'lab' },
      patientId: null,
    });
  });

  it('puts a complaint first, with the request it is about', async () => {
    const contact = { kind: 'contact', ...person };
    await send({ ...contact, message: 'سؤال عن الحجز', topic: 'question' });
    await send({
      ...contact,
      message: 'السعر كان مختلف',
      topic: 'complaint',
      reference: 'YC-482175',
    }).expect(204);
    expect(await listed('contact')).toMatchObject([
      { topic: 'complaint', reference: 'YC-482175' },
      { topic: 'question', reference: null },
    ]);
    const wrong = await send({ ...contact, message: 'سؤال', reference: 'a b' });
    expect(wrong.body.error.fields).toContain('reference');
  });

  it('follows a message from one call to the next', async () => {
    await send({ kind: 'contact', ...person, message: 'عندي شكوى' });
    await send({ kind: 'contact', ...person, message: 'رسالة تانية' });
    const [, { id }] = await listed('contact');
    const path = `/ops/enquiries/${id}`;
    const call = (body: object) =>
      clinic.call(clinic.staff, 'post', `${path}/calls`, body);
    await clinic
      .call(clinic.staff, 'put', `${path}/topic`, { topic: 'complaint' })
      .expect(204);
    expect((await listed('contact'))[0].id).toBe(id);

    const tomorrow = addDays(cairoDate(new Date()), 1);
    await call({ result: 'no_answer' }).expect(400);
    await call({ result: 'no_answer', callOn: '2026-01-01' }).expect(400);
    await call({ result: 'joining' }).expect(400);
    await call({ result: 'no_answer', callOn: tomorrow }).expect(204);
    expect(await listed('contact')).toHaveLength(1);
    expect(await listed('later')).toMatchObject([
      { id, callOn: tomorrow, isDue: false },
    ]);

    // The day comes, and it is back in its own list.
    const today = cairoDate(new Date());
    await test.model(Enquiry).updateOne({ _id: id }, { callOn: today });
    expect((await listed('contact'))[0]).toMatchObject({ id, isDue: true });

    await call({ result: 'solved', note: 'اتحلت بالتليفون' }).expect(204);
    await call({ result: 'solved' }).expect(409);
    const [done] = await listed('done');
    expect(done.steps).toMatchObject([
      { result: 'no_answer', callOn: tomorrow, by: 'team' },
      { result: 'solved', note: 'اتحلت بالتليفون' },
    ]);
    await clinic.call(clinic.staff, 'post', `${path}/reopen`).expect(204);
    await clinic.call(clinic.staff, 'post', `${path}/reopen`).expect(409);
    expect(await listed('contact')).toHaveLength(2);
  });

  it('leads from a message to the file of a patient we know', async () => {
    const mobile = clinic.patients.newMobile();
    await clinic.patients.signIn(mobile);
    await send({ kind: 'contact', ...person, mobile, message: 'سؤال عن طلبي' });
    const [{ patientId }] = await listed('contact');
    expect(patientId).toMatch(/^[a-f\d]{24}$/);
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
