import { getModelToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Model } from 'mongoose';
import request from 'supertest';
import { configureApp } from '../src/app.setup.js';
import { Area } from '../src/areas/area.schema.js';
import { AreaServiceState } from '../src/care-services/area-service-state.schema.js';
import { CareService } from '../src/care-services/care-service.schema.js';
import type { ServiceState } from '../src/care-services/service-state.js';
import { ServiceInterest } from '../src/service-interests/service-interest.schema.js';

const baseUri =
  process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/?replicaSet=rs0';

describe('Yano Care API (e2e)', () => {
  let app: NestExpressApplication;
  let areas: Model<Area>;
  let services: Model<CareService>;
  let areaStates: Model<AreaServiceState>;
  let interests: Model<ServiceInterest>;

  const http = () => request(app.getHttpServer());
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
    const uri = new URL(baseUri);
    uri.pathname = `/yanocare_e2e_${process.pid}`;
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = uri.toString();
    const { SeedModule } = await import('../src/seed/seed.module.js');
    const { SeedService } = await import('../src/seed/seed.service.js');

    const moduleRef = await Test.createTestingModule({ imports: [SeedModule] })
      .overrideProvider(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    areas = app.get(getModelToken(Area.name), { strict: false });
    services = app.get(getModelToken(CareService.name), { strict: false });
    areaStates = app.get(getModelToken(AreaServiceState.name), {
      strict: false,
    });
    interests = app.get(getModelToken(ServiceInterest.name), {
      strict: false,
    });
    await app.get(SeedService).run();
  });

  beforeEach(async () => {
    await Promise.all([areaStates.deleteMany({}), interests.deleteMany({})]);
  });

  afterAll(async () => {
    await areas.db.dropDatabase();
    await app.close();
  });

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
    const { SeedService } = await import('../src/seed/seed.service.js');
    await services.updateOne({ slug: 'medicines' }, { defaultState: 'hidden' });
    await app.get(SeedService).run();
    const { body } = await http().get('/api/v1/services').expect(200);
    expect(body).toHaveLength(11);
    await services.updateOne({ slug: 'medicines' }, { defaultState: 'listed' });
  });
});
