import type { Model } from 'mongoose';
import { Area } from '../src/areas/area.schema.js';
import { AreaServiceState } from '../src/care-services/area-service-state.schema.js';
import { CareService } from '../src/care-services/care-service.schema.js';
import type { ServiceState } from '../src/care-services/service-state.js';
import { ServiceInterest } from '../src/service-interests/service-interest.schema.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Services and interests (e2e)', () => {
  let test: TestApp;
  let areas: Model<Area>;
  let services: Model<CareService>;
  let areaStates: Model<AreaServiceState>;
  let interests: Model<ServiceInterest>;

  const http = () => test.http();
  const interest = {
    service: 'doctor-visit',
    area: 'maadi',
    name: 'مريم أحمد',
    mobile: '01012345678',
    consent: true,
  };

  async function setState(
    slug: string,
    area: string,
    state: ServiceState,
  ): Promise<void> {
    const service = await services.findOne({ slug }).orFail();
    const areaRow = await areas.findOne({ slug: area }).orFail();
    await areaStates.updateOne(
      { serviceId: service._id, areaId: areaRow._id },
      { state },
      { upsert: true },
    );
  }

  beforeAll(async () => {
    test = await startTestApp('services');
    areas = test.model(Area);
    services = test.model(CareService);
    areaStates = test.model(AreaServiceState);
    interests = test.model(ServiceInterest);
  });

  beforeEach(async () => {
    await Promise.all([areaStates.deleteMany({}), interests.deleteMany({})]);
  });

  afterAll(() => test.close());

  it('reports a healthy database', async () => {
    const { body } = await http().get('/api/health').expect(200);
    expect(body.status).toBe('ok');
  });

  it('lists all 12 services in order, with tests and scans bookable', async () => {
    const { body } = await http().get('/api/v1/services').expect(200);
    expect(body).toHaveLength(12);
    expect(body[0].slug).toBe('doctor-visit');
    const bookable = body
      .filter((service: { bookable: boolean }) => service.bookable)
      .map((service: { slug: string }) => service.slug);
    expect(bookable).toEqual(['lab-tests', 'scans']);
  });

  it('lists Cairo areas and hides inactive ones', async () => {
    await areas.updateOne({ slug: 'badr' }, { active: false });
    const { body } = await http().get('/api/v1/areas').expect(200);
    const slugs = body.map((area: { slug: string }) => area.slug);
    expect(slugs).toContain('maadi');
    expect(slugs).not.toContain('badr');
    await areas.updateOne({ slug: 'badr' }, { active: true });
  });

  it.each(['hidden', 'internal'] as const)(
    'never reveals a %s service',
    async (state) => {
      await setState('surgeries', 'maadi', state);
      const list = await http().get('/api/v1/services?area=maadi').expect(200);
      expect(list.body).toHaveLength(11);
      const { body } = await http()
        .get('/api/v1/services/surgeries?area=maadi')
        .expect(404);
      expect(body.error.code).toBe('service_not_found');
      await http()
        .post('/api/v1/service-interests')
        .send({ ...interest, service: 'surgeries' })
        .expect(404);
      // Another area keeps the default state.
      await http().get('/api/v1/services/surgeries?area=shubra').expect(200);
    },
  );

  it('opens a service in one area only', async () => {
    await setState('doctor-visit', 'maadi', 'pilot');
    const open = await http().get('/api/v1/services/doctor-visit?area=maadi');
    const closed = await http().get(
      '/api/v1/services/doctor-visit?area=shubra',
    );
    expect(open.body.bookable).toBe(true);
    expect(closed.body.bookable).toBe(false);
  });

  it('saves one interest per mobile, however it is written', async () => {
    await http().post('/api/v1/service-interests').send(interest).expect(204);
    await http()
      .post('/api/v1/service-interests')
      .send({ ...interest, mobile: '+20 101 234 5678', name: 'مريم' })
      .expect(204);
    const saved = await interests.find().lean();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      mobile: '+201012345678',
      name: 'مريم',
      consentVersion: 'contact-2027-01',
    });
  });

  it.each([
    ['mobile', { mobile: '12345' }],
    ['name', { name: ' ' }],
    ['consent', { consent: false }],
  ])('rejects a bad %s and names the field', async (field, change) => {
    const { body } = await http()
      .post('/api/v1/service-interests')
      .send({ ...interest, ...change })
      .expect(400);
    expect(body.error.code).toBe('validation_failed');
    expect(body.error.fields).toEqual([field]);
    expect(body.error.message.ar).toBeTruthy();
    expect(await interests.countDocuments()).toBe(0);
  });

  it('does not take an interest in a service that is already open', async () => {
    const { body } = await http()
      .post('/api/v1/service-interests')
      .send({ ...interest, service: 'lab-tests' })
      .expect(409);
    expect(body.error.code).toBe('service_already_open');
  });

  it('uses the same error shape for unknown routes and areas', async () => {
    const route = await http().get('/api/v1/nothing').expect(404);
    expect(route.body.error.code).toBe('not_found');
    const area = await http().get('/api/v1/services?area=mars').expect(404);
    expect(area.body.error.code).toBe('area_not_found');
  });

  it('keeps states chosen by staff when reference data is synced again', async () => {
    await services.updateOne({ slug: 'medicines' }, { defaultState: 'hidden' });
    await test.seed();
    const { body } = await http().get('/api/v1/services').expect(200);
    expect(body).toHaveLength(11);
    await services.updateOne({ slug: 'medicines' }, { defaultState: 'listed' });
  });
});
