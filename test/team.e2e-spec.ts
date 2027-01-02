import { Session } from '../src/auth/session.schema.js';
import { User } from '../src/auth/user.schema.js';
import { Clinic } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('The team of Yano Care (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let boss: Awaited<ReturnType<Clinic['addStaff']>>;

  beforeAll(async () => {
    test = await startTestApp('team');
    clinic = await Clinic.open(test);
    boss = await clinic.addStaff('admin');
  });
  afterAll(() => test.close());

  const call = (method: 'get' | 'post' | 'put', path = '', body?: object) =>
    clinic.call(boss.cookie, method, `/admin/team${path}`, body);
  const member = async (id: string) =>
    (await call('get').expect(200)).body.find(
      (row: { id: string }) => row.id === id,
    );
  const log = async () =>
    (await clinic.call(boss.cookie, 'get', '/admin/audit?group=access')).body
      .entries;

  it('shows the team, and nobody from a place', async () => {
    const place = await clinic.addStaff('provider', [clinic.lab]);
    const { body } = await call('get').expect(200);
    const emails = body.map(({ email }: { email: string }) => email);
    expect(emails).toContain(boss.email);
    expect(emails).not.toContain(place.email);
    expect(await member(boss.id)).toMatchObject({
      isMe: true,
      state: 'active',
      isSignedIn: true,
      lastSignInAt: expect.any(String),
    });
    await clinic.call(clinic.staff, 'get', '/admin/team').expect(403);
    await call('post', `/${place.id}/close`).expect(404);
    await call('put', `/${place.id}`, { name: 'حد', role: 'admin' }).expect(
      404,
    );
  });

  it('adds someone once, and waits for their password', async () => {
    const mona = { name: 'منى', email: 'mona@example.com', role: 'finance' };
    await call('post', '', { ...mona, role: 'provider' }).expect(400);
    await call('post', '', { ...mona, name: '' }).expect(400);
    const { body } = await call('post', '', mona).expect(200);
    await call('post', '', { ...mona, role: 'admin' }).expect(409);
    const user = await test.model(User).findOne({ email: mona.email }).orFail();
    const id = user._id.toString();
    expect(await member(id)).toMatchObject({
      state: 'waiting',
      role: 'finance',
      lastSignInAt: null,
      linkEndsAt: expect.any(String),
    });
    await test
      .model(User)
      .updateOne({ _id: id }, { inviteExpiresAt: new Date(0) });
    expect((await member(id)).state).toBe('expired');
    const again = await call('post', `/${id}/link`).expect(200);
    await clinic.acceptInvite(body.link.split('#')[1]).expect(400);
    await clinic.acceptInvite(again.body.link.split('#')[1]).expect(204);
    expect((await member(id)).state).toBe('active');
  });

  it('changes a role at once, and keeps the password', async () => {
    const person = await clinic.addStaff('catalogue');
    await clinic.call(person.cookie, 'get', '/ops/requests').expect(403);
    const change = { name: 'عمر', role: 'operations' };
    await call('put', `/${person.id}`, change).expect(204);
    await clinic.call(person.cookie, 'get', '/ops/requests').expect(200);
    await clinic.workSignIn(person.email).expect(200);
    expect(await member(person.id)).toMatchObject(change);
    const [renamed, changed] = await log();
    expect(renamed).toMatchObject({ action: 'staff_renamed', to: null });
    expect(changed).toMatchObject({
      action: 'role_changed',
      about: { en: person.email },
      to: 'operations',
    });
  });

  it('signs out everywhere, and the password still works', async () => {
    const person = await clinic.addStaff('operations');
    await call('post', `/${person.id}/sign-out`).expect(204);
    await clinic.call(person.cookie, 'get', '/ops/requests').expect(401);
    expect((await member(person.id)).isSignedIn).toBe(false);
    await clinic.workSignIn(person.email).expect(200);
  });

  it('closes an account, tells by whom, and opens it again', async () => {
    const person = await clinic.addStaff('operations');
    const { reference } = await clinic.newRequest();
    await clinic
      .call(person.cookie, 'post', `/ops/requests/${reference}/take`)
      .expect(204);
    expect((await member(person.id)).openRequests).toBe(1);

    await call('post', `/${person.id}/close`).expect(204);
    await call('post', `/${person.id}/close`).expect(404);
    expect(await member(person.id)).toMatchObject({
      state: 'closed',
      openRequests: 0,
      closed: { by: boss.email },
    });
    await clinic.workSignIn(person.email).expect(400);

    const { body } = await call('post', `/${person.id}/reopen`).expect(200);
    await call('post', `/${person.id}/reopen`).expect(404);
    await clinic.workSignIn(person.email).expect(400);
    await clinic.acceptInvite(body.link.split('#')[1]).expect(204);
    expect(await member(person.id)).toMatchObject({
      state: 'active',
      role: 'operations',
      closed: null,
    });
  });

  it('never lets administrators change their own access', async () => {
    const name = 'المدير';
    for (const [method, path, body] of [
      ['put', '', { name, role: 'finance' }],
      ['post', '/link'],
      ['post', '/sign-out'],
      ['post', '/close'],
    ] as const) {
      const answer = await call(method, `/${boss.id}${path}`, body).expect(409);
      expect(answer.body.error.code).toBe('own_access');
    }
    expect(await test.model(Session).countDocuments({})).toBeGreaterThan(0);
  });

  it('never moves someone of the team to a place', async () => {
    const person = await clinic.addStaff('finance');
    const { body } = await clinic
      .call(boss.cookie, 'put', '/admin/staff', {
        email: person.email,
        role: 'provider',
        mobile: clinic.patients.newMobile(),
        branchIds: [clinic.lab],
      })
      .expect(409);
    expect(body.error.code).toBe('email_taken');
    for (const path of ['remove', 'reset-password']) {
      await clinic
        .call(boss.cookie, 'post', `/admin/staff/${path}`, {
          email: person.email,
        })
        .expect(409);
    }
  });
});
