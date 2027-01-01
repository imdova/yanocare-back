import { readSheet } from 'read-excel-file/node';
import { AuditLog } from '../src/audit/audit-log.schema.js';
import { ServiceInterest } from '../src/service-interests/service-interest.schema.js';
import { Clinic } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('People who wait for a service (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  const path = '/ops/service-interests';

  beforeAll(async () => {
    test = await startTestApp('interests');
    clinic = await Clinic.open(test);
  });
  beforeEach(async () => {
    await test.model(ServiceInterest).deleteMany({});
  });
  afterAll(() => test.close());

  const leaveNumber = (changes: object = {}) =>
    test
      .http()
      .post('/api/v1/service-interests')
      .send({
        service: 'doctor-visit',
        area: 'maadi',
        name: 'مريم أحمد',
        mobile: '01012345678',
        consent: true,
        ...changes,
      })
      .expect(204);
  const search = async (filters: object = {}) =>
    (
      await clinic
        .call(clinic.staff, 'post', `${path}/search`, filters)
        .expect(200)
    ).body;
  const followUp = (id: string, body: object) =>
    clinic.call(clinic.staff, 'post', `${path}/${id}/follow-ups`, body);

  it('counts the demand by service and area', async () => {
    await leaveNumber();
    await leaveNumber({ mobile: '01012345679' });
    await leaveNumber({ service: 'surgeries', area: 'shubra' });
    const { body } = await clinic
      .call(clinic.staff, 'get', `${path}/demand`)
      .expect(200);
    expect(body.total).toBe(3);
    expect(body.services[0]).toMatchObject({ slug: 'doctor-visit', count: 2 });
    expect(body.areas.map(({ slug }: { slug: string }) => slug)).toEqual([
      'maadi',
      'shubra',
    ]);
    expect(body.cells).toContainEqual({
      service: 'doctor-visit',
      area: 'maadi',
      count: 2,
    });
  });

  it('finds people by service, area, status and mobile', async () => {
    await leaveNumber();
    await leaveNumber({ service: 'surgeries', mobile: '01012345679' });
    expect((await search()).total).toBe(2);
    expect((await search({ service: 'surgeries' })).total).toBe(1);
    expect((await search({ area: 'shubra' })).total).toBe(0);
    const { rows } = await search({ mobile: '010 1234 5678', status: 'new' });
    expect(rows).toMatchObject([
      {
        name: 'مريم أحمد',
        mobile: '+201012345678',
        service: { slug: 'doctor-visit' },
        area: { slug: 'maadi' },
        status: 'new',
        followUps: [],
      },
    ]);
  });

  it('counts people from before there was a status as new', async () => {
    await leaveNumber();
    await test
      .model(ServiceInterest)
      .collection.updateMany({}, { $unset: { status: 1, followUps: 1 } });
    const { rows } = await search({ status: 'new' });
    expect(rows[0]).toMatchObject({ status: 'new', followUps: [] });
    await followUp(rows[0].id, { note: 'هنكلمها بكرة' }).expect(204);
  });

  it('keeps who called, when and what they said', async () => {
    await leaveNumber();
    const [{ id }] = (await search()).rows;
    await followUp(id, { status: 'called', note: 'عايزة عيادة قريبة' }).expect(
      204,
    );
    await followUp(id, { status: 'not_interested' }).expect(204);
    const [row] = (await search()).rows;
    expect(row.status).toBe('not_interested');
    expect(row.followUps).toMatchObject([
      {
        to: 'called',
        note: 'عايزة عيادة قريبة',
        by: expect.stringContaining('@'),
      },
      { to: 'not_interested', note: null },
    ]);
    await followUp(id, {}).expect(400);
    await followUp('0'.repeat(24), { status: 'called' }).expect(404);

    // The same person asks again, so someone should call again.
    await leaveNumber();
    expect((await search()).rows[0].status).toBe('new');
  });

  it('marks several people at once, without undoing a later answer', async () => {
    await leaveNumber();
    await leaveNumber({ mobile: '01012345679' });
    const { rows } = await search();
    const ids = rows.map(({ id }: { id: string }) => id);
    await followUp(ids[0], { status: 'booked' }).expect(204);
    await clinic
      .call(clinic.staff, 'post', `${path}/called`, { ids })
      .expect(204);
    expect((await search({ status: 'booked' })).total).toBe(1);
    expect((await search({ status: 'called' })).total).toBe(1);
  });

  it('gives an Excel file and logs who took it', async () => {
    await leaveNumber();
    await leaveNumber({ service: 'surgeries', mobile: '01012345679' });
    const { body } = await clinic
      .call(clinic.staff, 'get', `${path}/file?service=surgeries`)
      .buffer()
      .parse((response, done) => {
        const parts: Buffer[] = [];
        response.on('data', (part: Buffer) => parts.push(part));
        response.on('end', () => done(null, Buffer.concat(parts)));
      })
      .expect(200);
    const rows = await readSheet(body as Buffer);
    expect(rows).toHaveLength(2);
    expect(rows[1].slice(0, 2)).toEqual(['مريم أحمد', '01012345679']);
    const logged = await test
      .model(AuditLog)
      .findOne({ action: 'interests_exported' })
      .orFail();
    expect(logged.entity).toBe('surgeries');
  });

  it('is closed to everyone but operations and administrators', async () => {
    const finance = await clinic.addStaff('finance');
    const place = await clinic.addStaff('provider', [clinic.lab]);
    for (const { cookie } of [finance, place]) {
      await clinic.call(cookie, 'get', `${path}/demand`).expect(403);
      await clinic.call(cookie, 'post', `${path}/search`, {}).expect(403);
      await clinic.call(cookie, 'get', `${path}/file`).expect(403);
    }
  });
});
