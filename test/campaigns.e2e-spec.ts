import { randomUUID } from 'node:crypto';
import { Booking } from '../src/bookings/booking.schema.js';
import { addDays, cairoDate } from '../src/shared/cairo-date.js';
import { Clinic, labSlot } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Campaigns (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let admin: string;
  const today = cairoDate(new Date());

  const form = (changes: object = {}) => ({
    submissionId: randomUUID(),
    name: 'إعلان تحاليل يناير',
    channel: 'facebook',
    page: 'offer',
    startDay: today,
    endDay: null,
    budget: 500_000,
    ...changes,
  });
  const add = async (body: object, cookie = clinic.staff) =>
    (await clinic.call(cookie, 'post', '/campaigns', body).expect(201)).body
      .id as string;
  const get = async (path = '', cookie = clinic.staff) =>
    (await clinic.call(cookie, 'get', `/campaigns${path}`).expect(200)).body;

  beforeAll(async () => {
    test = await startTestApp('campaigns');
    clinic = await Clinic.open(test);
    admin = (await clinic.addStaff('admin')).cookie;
  });
  afterAll(() => test.close());

  it('counts the requests that its link brought', async () => {
    const body = form();
    const id = await add(body);
    expect(await add(body)).toBe(id);
    const { tracking } = await get(`/${id}`);
    expect(tracking).toMatch(/^facebook \/ yc-[0-9a-f]{6}$/);

    await clinic.newRequest({ campaign: tracking });
    await clinic.newRequest({ campaign: tracking });
    await clinic.newRequest();
    const { campaigns, direct } = await get();
    expect(campaigns).toHaveLength(1);
    expect(campaigns[0]).toMatchObject({
      state: 'running',
      spent: 0,
      spentAt: null,
      numbers: { requests: 2, completed: 0 },
    });
    expect(direct).toEqual({ requests: 1, completed: 0 });
    expect((await get(`/${id}`)).areas).toEqual([
      expect.objectContaining({ requests: 2, completed: 0 }),
    ]);
  });

  it('shows administrators only what a campaign earned', async () => {
    const id = await add(form({ name: 'حملة العمولة' }));
    const { tracking } = await get(`/${id}`);
    const booking = await clinic.newBooking({ campaign: tracking });
    const { body: branches } = await clinic.call(
      admin,
      'get',
      '/admin/branches',
    );
    const { providerId } = branches.find(
      (branch: { id: string }) => branch.id === clinic.lab,
    );
    await clinic
      .call(admin, 'put', `/finance/contracts/${providerId}`, { rate: 1000 })
      .expect(204);
    await clinic.confirm(booking.a, labSlot).expect(204);
    await test
      .model(Booking)
      .updateOne(
        { code: booking.a },
        { 'visit.slotAt': new Date(Date.now() - 1000) },
      );
    await clinic
      .call(clinic.staff, 'post', `/staff/bookings/${booking.a}/complete`)
      .expect(204);
    expect((await get(`/${id}`, admin)).earned).toBe(8_500);
    expect((await get(`/${id}`)).earned).toBeNull();
  });

  it('keeps the link while the details change', async () => {
    const id = await add(form());
    const { tracking } = await get(`/${id}`);
    const { submissionId: _, ...changed } = form({
      name: 'اسم تاني',
      channel: 'instagram',
      startDay: addDays(today, 3),
    });
    await clinic
      .call(clinic.staff, 'put', `/campaigns/${id}`, changed)
      .expect(204);
    await clinic
      .call(clinic.staff, 'put', `/campaigns/${id}/spent`, { spent: 120_050 })
      .expect(204);
    expect(await get(`/${id}`)).toMatchObject({
      name: 'اسم تاني',
      tracking,
      state: 'coming',
      spent: 120_050,
      spentAt: expect.any(String),
    });
    await clinic
      .call(clinic.staff, 'post', `/campaigns/${id}/stop`)
      .expect(204);
    expect((await get(`/${id}`)).state).toBe('ended');
    await clinic
      .call(clinic.staff, 'post', `/campaigns/${id}/resume`)
      .expect(204);
    expect((await get(`/${id}`)).state).toBe('coming');
  });

  it('takes over a link that nobody wrote down', async () => {
    const tracking = 'google / winter';
    await clinic.newRequest({ campaign: tracking });
    expect((await get()).unregistered).toEqual([
      { tracking, requests: 1, completed: 0 },
    ]);
    const id = await add(form({ channel: 'google', tracking }));
    expect((await get(`/${id}`)).numbers.requests).toBe(1);
    expect((await get()).unregistered).toEqual([]);
    await clinic
      .call(clinic.staff, 'post', '/campaigns', form({ tracking }))
      .expect(409);
  });

  it('refuses wrong dates, money and people', async () => {
    const send = (changes: object, cookie = clinic.staff) =>
      clinic.call(cookie, 'post', '/campaigns', form(changes));
    await send({ endDay: addDays(today, -1) }).expect(400);
    await send({ budget: 10.5 }).expect(400);
    await send({ channel: 'radio' }).expect(400);
    await send({}, (await clinic.addStaff('finance')).cookie).expect(403);
    await clinic
      .call(clinic.staff, 'get', `/campaigns/${'0'.repeat(24)}`)
      .expect(404);
  });
});
