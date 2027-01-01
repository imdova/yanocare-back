import { AuditLog } from '../src/audit/audit-log.schema.js';
import { SignInCode } from '../src/auth/sign-in-code.schema.js';
import { User } from '../src/auth/user.schema.js';
import { Booking } from '../src/bookings/booking.schema.js';
import { Clinic, inDays, labSlot, scanSlot } from './clinic.js';
import { photo } from './patient.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Operations, places and administration (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let labStaff: { mobile: string; cookie: string };
  let admin: string;

  beforeAll(async () => {
    test = await startTestApp('staff');
    clinic = await Clinic.open(test);
    labStaff = await clinic.addStaff('provider', [clinic.lab]);
    admin = (await clinic.addStaff('admin')).cookie;
  });
  afterAll(() => test.close());

  const tab = async (name: string) =>
    (
      await clinic
        .call(labStaff.cookie, 'get', `/staff/bookings?tab=${name}`)
        .expect(200)
    ).body;

  it('moves a request between the groups as it goes on', async () => {
    const { reference, cookie } = await clinic.newRequest();
    const group = async (name: string) => {
      const { body } = await clinic
        .call(clinic.staff, 'get', `/ops/requests?group=${name}`)
        .expect(200);
      return body.requests.some(
        (row: { reference: string }) => row.reference === reference,
      );
    };
    expect(await group('ours')).toBe(true);
    await clinic
      .call(
        clinic.staff,
        'post',
        `/ops/requests/${reference}/offers`,
        clinic.offers(),
      )
      .expect(201);
    expect(await group('ours')).toBe(false);
    expect(await group('patient')).toBe(true);
    await clinic.call(cookie, 'get', '/ops/requests').expect(403);
    await clinic.call(labStaff.cookie, 'get', '/ops/requests').expect(403);
  });

  it('opens a prescription for operations only, and logs every view', async () => {
    const { reference, cookie } = await clinic.newRequest({ items: [] }, [
      photo,
    ]);
    const { body } = await clinic
      .call(clinic.staff, 'get', `/ops/requests/${reference}`)
      .expect(200);
    expect(body.patient.name).toBe('مريض تجريبي');
    const { id } = body.attachments[0];
    const path = `/ops/attachments/${id}`;
    const opened = await clinic.call(clinic.staff, 'get', path).expect(200);
    expect(opened.headers['content-type']).toBe('image/jpeg');
    expect(opened.headers['cache-control']).toBe('no-store');
    expect(opened.body).toEqual(photo);
    for (const stranger of [cookie, labStaff.cookie]) {
      await clinic.call(stranger, 'get', path).expect(403);
    }
    expect(
      await test
        .model(AuditLog)
        .countDocuments({ action: 'prescription_viewed', entity: id }),
    ).toBe(1);
  });

  it('lets a prescription be read, item by item, before the offers', async () => {
    const { reference } = await clinic.newRequest({ items: [] }, [photo]);
    const path = `/ops/requests/${reference}`;
    const empty = await clinic
      .call(clinic.staff, 'post', `${path}/offers`, clinic.offers())
      .expect(400);
    expect(empty.body.error.code).toBe('offer_items_mismatch');
    await clinic
      .call(clinic.staff, 'put', `${path}/items`, {
        items: [
          { slug: 'cbc' },
          { slug: 'vitamin-d' },
          { slug: 'knee-mri', side: 'right' },
        ],
      })
      .expect(204);
    await clinic
      .call(clinic.staff, 'post', `${path}/offers`, clinic.offers())
      .expect(201);
  });

  it('shows a lab its own visits, without the name until it confirms', async () => {
    const { a, b } = await clinic.newBooking();
    expect(test.sms.last.get(labStaff.mobile)).toContain('/lab');
    const find = (list: { bookings: { code: string }[] }, code: string) =>
      list.bookings.find((booking) => booking.code === code);
    const fresh = await tab('new');
    expect(find(fresh, a)).toMatchObject({ patientName: null, total: 85_000 });
    expect(find(fresh, b)).toBeUndefined();

    const answer = (code: string, slotAt: string) =>
      clinic.call(labStaff.cookie, 'post', `/staff/bookings/${code}/confirm`, {
        slotAt,
      });
    await answer(b, scanSlot).expect(404);
    await answer(a, labSlot).expect(204);
    expect(find(await tab('confirmed'), a)).toMatchObject({
      patientName: 'مريض تجريبي',
    });
  });

  it('gives the home address only to the lab that confirmed a home visit', async () => {
    const homeAddress = 'شارع 9، عمارة 5، شقة 2';
    const { reference, cookie, mobile } = await clinic.newRequest({
      homeCollection: true,
      homeAddress,
      items: [{ slug: 'cbc' }],
    });
    const visit = clinic.labVisit({
      lines: [{ slug: 'cbc', price: 20_000 }],
      homeCollectionFee: 5_000,
    });
    const path = `/requests/${reference}/offers`;
    const sent = await clinic
      .call(clinic.staff, 'post', `/ops${path}`, clinic.offers([visit]))
      .expect(201);
    await clinic
      .call(cookie, 'post', `${path}/${sent.body.offers[0].id}/accept`)
      .expect(204);
    expect(JSON.stringify(await tab('new'))).not.toContain(homeAddress);
    const code = `${reference.replace('YC-', '')}-A`;
    await clinic.confirm(code, labSlot).expect(204);
    const { bookings } = await tab('confirmed');
    expect(
      bookings.find((b: { code: string }) => b.code === code).homeVisit,
    ).toEqual({ address: homeAddress, mobile });
  });

  it('lets the patient accept another time that the lab offers', async () => {
    const { a, cookie, mobile, path } = await clinic.newBooking();
    const other = inDays(4);
    await clinic
      .call(labStaff.cookie, 'post', `/staff/bookings/${a}/propose`, {
        slotAt: other,
      })
      .expect(204);
    expect(test.sms.last.get(mobile)).toContain('ميعاد تاني');
    const accept = (slotAt: string) =>
      clinic.call(cookie, 'post', `/bookings/${a}/accept-time`, { slotAt });
    await accept(inDays(5)).expect(409);
    await accept(other).expect(204);
    await accept(other).expect(204);
    const { body } = await clinic.call(cookie, 'get', `${path}/bookings`);
    expect(body[0]).toMatchObject({
      status: 'confirmed',
      slotAt: other,
      proposedSlotAt: null,
    });
  });

  it('marks arrival and completion from the day of the visit', async () => {
    const { a } = await clinic.newBooking();
    await clinic.confirm(a, labSlot).expect(204);
    const act = (action: string) =>
      clinic.call(labStaff.cookie, 'post', `/staff/bookings/${a}/${action}`);
    const early = await act('arrive').expect(409);
    expect(early.body.error.code).toBe('too_early');
    await test
      .model(Booking)
      .updateOne({ code: a }, { 'visit.slotAt': new Date() });
    await act('arrive').expect(204);
    await act('complete').expect(204);
    await act('no-show').expect(409);
    expect((await tab('done')).counts.done).toBe(1);
  });

  it('adds a place that stays closed until its licence is checked', async () => {
    const text = (ar: string, en: string) => ({ ar, en });
    await clinic
      .call(admin, 'post', '/admin/branches', {
        provider: {
          type: 'lab',
          name: text('معمل جديد', 'New lab'),
          licenceNumber: '456',
        },
        branch: {
          name: text('شبرا', 'Shubra'),
          area: 'shubra',
          address: text('شارع شبرا', 'Shubra Street'),
          phone: '0221111111',
          latitude: 30.1,
          longitude: 31.24,
        },
      })
      .expect(204);
    const offered = async () => {
      const { body } = await clinic.call(clinic.staff, 'get', '/ops/branches');
      return body.some((b: { licenceNumber: string }) => {
        return b.licenceNumber === '456';
      });
    };
    expect(await offered()).toBe(false);
    const { body } = await clinic.call(admin, 'get', '/admin/branches');
    await clinic
      .call(admin, 'put', `/admin/branches/${body[0].id}/verified`, {
        verified: true,
      })
      .expect(204);
    expect(await offered()).toBe(true);
    await clinic.call(clinic.staff, 'get', '/admin/branches').expect(403);
  });

  describe('work accounts', () => {
    const add = (email: string, changes: object = {}) =>
      clinic.call(admin, 'put', '/admin/staff', {
        email,
        role: 'operations',
        ...changes,
      });
    const tokenOf = ({ link }: { link: string }) => link.split('#')[1];
    const queue = (cookie: string) =>
      clinic.call(cookie, 'get', '/ops/requests');

    it('opens with a private link that works once', async () => {
      const { body } = await add(' New.Person@Example.com ').expect(200);
      await clinic.workSignIn('new.person@example.com').expect(400);
      const invite = await test
        .http()
        .post('/api/v1/auth/staff/invite')
        .send({ token: tokenOf(body) })
        .expect(200);
      expect(invite.body).toEqual({
        email: 'new.person@example.com',
        screen: '/staff',
        codeGoesTo: null,
      });
      await clinic
        .acceptInvite(tokenOf(body), { password: 'short' })
        .expect(400);
      const both = await Promise.all([
        clinic.acceptInvite(tokenOf(body)),
        clinic.acceptInvite(tokenOf(body)),
      ]);
      expect(new Set(both.map(({ status }) => status))).toEqual(
        new Set([204, 400]),
      );

      const { headers } = await clinic
        .workSignIn('NEW.person@example.com')
        .expect(200);
      expect(headers['set-cookie'][0]).toContain('Max-Age=43200');
      await queue(headers['set-cookie'][0]).expect(200);
    });

    it('confirms the mobile of a place with a code, once', async () => {
      const email = 'lab@example.com';
      const mobile = clinic.patients.newMobile();
      const place = { role: 'provider', branchIds: [clinic.lab] };
      await add(email, place).expect(400);
      await add(email, { mobile }).expect(400);
      const first = await add(email, { ...place, mobile }).expect(200);
      const token = tokenOf(first.body);
      await clinic.acceptInvite(token).expect(400);

      // No message about visits before the number is confirmed.
      await clinic.newBooking();
      expect(test.sms.last.has(mobile)).toBe(false);

      await clinic.sendInviteCode(token).expect(204);
      const code = test.sms.codeFor(mobile);
      await clinic.acceptInvite(token, { code }).expect(204);
      await clinic.newBooking();
      expect(test.sms.last.get(mobile)).toContain('/lab');

      const again = await clinic
        .call(admin, 'post', '/admin/staff/reset-password', { email })
        .expect(200);
      await clinic.acceptInvite(tokenOf(again.body)).expect(204);
    });

    it('refuses a link after seven days', async () => {
      const email = 'late@example.com';
      const { body } = await add(email).expect(200);
      await test
        .model(User)
        .updateOne({ email }, { inviteExpiresAt: new Date() });
      const late = await clinic.acceptInvite(tokenOf(body)).expect(400);
      expect(late.body.error.code).toBe('invite_invalid');
    });

    it('locks after five wrong passwords, even sent at once', async () => {
      const { email } = await clinic.addStaff('operations');
      const wrong = await Promise.all(
        Array.from({ length: 8 }, () => clinic.workSignIn(email, 'wrong one')),
      );
      expect(wrong.every(({ status }) => status === 400)).toBe(true);
      await clinic.workSignIn(email).expect(400);
      await test
        .model(User)
        .updateOne({ email }, { passwordLockedUntil: new Date(0) });
      await clinic.workSignIn(email).expect(200);
      // A right password starts the count again.
      for (let i = 0; i < 4; i++) await clinic.workSignIn(email, 'wrong one');
      await clinic.workSignIn(email).expect(200);
      await clinic.workSignIn(email, 'wrong one').expect(400);
      await clinic.workSignIn(email).expect(200);
    });

    it('answers the same for an unknown email and a wrong password', async () => {
      const { email } = await clinic.addStaff('finance');
      const unknown = await clinic.workSignIn('nobody@example.com');
      const wrong = await clinic.workSignIn(email, 'wrong one');
      expect(unknown.body).toEqual(wrong.body);
    });

    it('signs out everywhere on a new link or when removed', async () => {
      const person = await clinic.addStaff('operations');
      const { body } = await clinic
        .call(admin, 'post', '/admin/staff/reset-password', {
          email: person.email,
        })
        .expect(200);
      await queue(person.cookie).expect(401);
      await clinic.workSignIn(person.email).expect(400);
      const { headers } = await clinic.acceptInvite(tokenOf(body)).expect(204);
      await clinic
        .call(admin, 'post', '/admin/staff/remove', { email: person.email })
        .expect(204);
      await queue(headers['set-cookie'][0]).expect(401);
      await clinic.workSignIn(person.email).expect(400);
    });

    describe('with a mailbox', () => {
      beforeAll(() => void (test.emails.isOn = true));
      afterAll(() => void (test.emails.isOn = false));
      const deviceOf = (headers: Record<string, unknown>) =>
        (headers['set-cookie'] as string[]).find((cookie) =>
          cookie.startsWith('yc_device'),
        );

      it('emails the link and opens the right screen', async () => {
        const email = 'mail@example.com';
        const { body } = await add(email, {
          role: 'provider',
          branchIds: [clinic.lab],
          mobile: clinic.patients.newMobile(),
        }).expect(200);
        expect(body.emailed).toBe(true);
        expect(test.emails.sent.at(-1)?.to).toBe(email);
        expect(test.emails.lastSecret()).toBe(tokenOf(body));
        const invite = await test
          .http()
          .post('/api/v1/auth/staff/invite')
          .send({ token: tokenOf(body) });
        expect(invite.body.screen).toBe('/lab');
      });

      it('asks for a code once on a new device', async () => {
        const { email } = await clinic.addStaff('operations');
        const first = await clinic.workSignIn(email).expect(200);
        expect(first.body).toEqual({ codeSent: true });
        expect(first.headers['set-cookie']).toBeUndefined();
        const code = test.emails.lastSecret();

        // Asking again within a minute sends nothing and keeps the code.
        const count = test.emails.sent.length;
        await clinic.workSignIn(email).expect(200);
        expect(test.emails.sent).toHaveLength(count);

        const wrong = code === '000000' ? '000001' : '000000';
        await clinic.workSignIn(email, undefined, { code: wrong }).expect(400);
        await clinic.workSignIn(email, 'wrong one', { code }).expect(400);
        const opened = await clinic
          .workSignIn(email, undefined, { code })
          .expect(200);
        expect(opened.body).toEqual({ codeSent: false });
        const device = deviceOf(opened.headers);

        const again = await clinic
          .workSignIn(email, undefined, { device })
          .expect(200);
        expect(again.body).toEqual({ codeSent: false });
        // A code works once, and a device of one person is no use to another.
        await clinic.workSignIn(email, undefined, { code }).expect(400);
        const other = await clinic.addStaff('finance');
        const stranger = await clinic.workSignIn(other.email, undefined, {
          device,
        });
        expect(stranger.body).toEqual({ codeSent: true });
      });

      it('stops guessing the code, even with the right password', async () => {
        const { email } = await clinic.addStaff('operations');
        await clinic.workSignIn(email).expect(200);
        const code = test.emails.lastSecret();
        const wrong = code === '000000' ? '000001' : '000000';
        for (let i = 0; i < 4; i++) {
          await clinic.workSignIn(email, undefined, { code: wrong });
        }
        await clinic.workSignIn(email, undefined, { code }).expect(400);
      });

      it('lets a person choose a new password by email', async () => {
        const person = await clinic.addStaff('operations');
        const forgot = (email: string) =>
          test
            .http()
            .post('/api/v1/auth/staff/forgot')
            .send({ email })
            .expect(204);
        const before = test.emails.sent.length;
        await forgot('nobody@example.com');
        expect(test.emails.sent).toHaveLength(before);
        await forgot(person.email);
        await forgot(person.email);
        expect(test.emails.sent).toHaveLength(before + 1);

        // Until the link is used, nothing changes for the person.
        await queue(person.cookie).expect(200);
        const password = 'a brand new phrase';
        const token = test.emails.lastSecret();
        const { headers } = await clinic
          .acceptInvite(token, { password })
          .expect(204);
        await queue(person.cookie).expect(401);
        await clinic.workSignIn(person.email).expect(400);
        await clinic
          .workSignIn(person.email, password, { device: deviceOf(headers) })
          .expect(200);
      });
    });

    it('never mixes a work account with a patient account', async () => {
      const place = await clinic.addStaff('provider', [clinic.lab]);
      await clinic.call(place.cookie, 'get', '/requests').expect(401);
      await clinic.call(place.cookie, 'get', '/account/people').expect(401);
      // The same mobile signs in as a patient, without any work access.
      await test.model(SignInCode).deleteMany({ mobile: place.mobile });
      const patient = await clinic.patients.signIn(place.mobile);
      await clinic.call(patient, 'get', '/requests').expect(200);
      const refused = await clinic
        .call(patient, 'get', '/staff/bookings')
        .expect(403);
      expect(refused.body.error.code).toBe('work_account_needed');
    });

    it('takes access away from staff who signed in with a mobile', async () => {
      const mobile = clinic.patients.newMobile();
      const cookie = await clinic.patients.signIn(mobile);
      await test.model(User).updateOne({ mobile }, { roles: ['admin'] });
      await test.seed();
      await clinic.call(cookie, 'get', '/admin/staff').expect(403);
      const user = await test.model(User).findOne({ mobile });
      expect(user?.roles).toEqual(['patient']);
    });
  });

  it('counts what each advert brought', async () => {
    const campaign = 'facebook / january';
    await clinic.newRequest({ campaign });
    await clinic.newRequest({ campaign });
    const { body } = await clinic
      .call(clinic.staff, 'get', '/ops/campaigns')
      .expect(200);
    expect(body).toContainEqual({
      campaign,
      requests: 2,
      booked: 0,
      completed: 0,
    });
    expect(
      body.some((row: { campaign: string | null }) => row.campaign === null),
    ).toBe(true);
  });

  it('stops an administrator from removing their own access', async () => {
    const own = await clinic.addStaff('admin');
    const { body } = await clinic
      .call(own.cookie, 'put', '/admin/staff', {
        email: own.email,
        role: 'finance',
      })
      .expect(409);
    expect(body.error.code).toBe('own_access');
    const user = await test.model(User).findOne({ email: own.email });
    expect(user?.roles).toEqual(['admin']);
  });
});
