import { User } from '../src/auth/user.schema.js';
import { BranchPrice } from '../src/prices/branch-price.schema.js';
import { writePriceSheet } from '../src/prices/price-sheet.js';
import { Branch } from '../src/providers/branch.schema.js';
import { Clinic, staffPassword } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Managers of places (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let manager: { cookie: string; email: string };
  let reception: { cookie: string; email: string };
  let admin: string;

  const hours = { opensAt: '09:00', closesAt: '21:00', closedDays: [5] };
  const pricesOf = (branchId: string) => `/place/branches/${branchId}/prices`;
  const item = (slug: string, price: number | null, preparation = '') => ({
    slug,
    price,
    exclusions: '',
    preparation,
  });
  const mine = async () =>
    (await clinic.call(manager.cookie, 'get', '/place').expect(200)).body;

  beforeAll(async () => {
    test = await startTestApp('place_management');
    test.emails.isOn = true;
    clinic = await Clinic.open(test);
    manager = await clinic.addStaff('place_manager', [clinic.lab]);
    reception = await clinic.addStaff('provider', [clinic.lab]);
    admin = (await clinic.addStaff('admin')).cookie;
  });
  beforeEach(async () => {
    await test.model(BranchPrice).deleteMany({});
  });
  afterAll(() => test.close());

  it('shows a manager their own branches only', async () => {
    expect(await mine()).toMatchObject({
      name: { ar: 'مكان تجريبي' },
      type: 'lab',
      branches: [{ id: clinic.lab, isOpen: true }],
    });
    // A manager can still answer requests, as reception does.
    await clinic
      .call(manager.cookie, 'get', '/staff/bookings?tab=new')
      .expect(200);
  });

  it('keeps everyone else out', async () => {
    const patient = await clinic.patients.signIn();
    for (const cookie of [patient, reception.cookie, clinic.staff, admin]) {
      await clinic.call(cookie, 'get', '/place').expect(403);
      await clinic.call(cookie, 'get', '/place/people').expect(403);
      await clinic.call(cookie, 'get', pricesOf(clinic.lab)).expect(403);
    }
    for (const path of [
      '/ops/price-lists',
      '/admin/places',
      '/admin/staff',
      '/admin/team',
    ]) {
      await clinic.call(manager.cookie, 'get', path).expect(403);
    }
  });

  it('never reaches the branches of another place', async () => {
    const path = pricesOf(clinic.unverified);
    const call = (method: 'get' | 'post' | 'put', to: string, body?: object) =>
      clinic.call(manager.cookie, method, to, body).expect(404);
    await call('get', path);
    await call('put', path, { prices: [item('cbc', 100)] });
    await call('post', `${path}/confirm`);
    await call('get', `${path}/file`);
    await call('post', `${path}/file/check`);
    await call('post', `${path}/file/save`);
    await call('put', `/place/branches/${clinic.unverified}/visits`, {
      hours,
      homeCollectionFee: null,
      insurers: [],
    });
    expect(await test.model(BranchPrice).countDocuments()).toBe(0);
  });

  it('saves the prices that changed, and confirms the rest', async () => {
    const save = (prices: object[]) =>
      clinic.call(manager.cookie, 'put', pricesOf(clinic.lab), { prices });
    await save([item('cbc', 20_000), item('tsh', 9_000)]).expect(200);
    const { body } = await save([item('cbc', 25_000, 'صايم')]).expect(200);
    expect(body.changes).toMatchObject([{ from: 20_000, to: 25_000 }]);

    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    await test.model(BranchPrice).updateMany({}, { checkedAt: old });
    const range = async () =>
      (await test.http().get('/api/v1/catalogue/items/cbc/prices').expect(200))
        .body.range;
    expect(await range()).toBeNull();
    await clinic
      .call(manager.cookie, 'post', `${pricesOf(clinic.lab)}/confirm`)
      .expect(204);
    expect(await range()).toMatchObject({ from: 25_000 });

    const list = await clinic
      .call(manager.cookie, 'get', pricesOf(clinic.lab))
      .expect(200);
    const row = (slug: string) =>
      list.body.items.find((found: { slug: string }) => found.slug === slug);
    expect(row('cbc')).toMatchObject({ price: 25_000, preparation: 'صايم' });
    expect(row('tsh').price).toBe(9_000);
    expect(new Date(list.body.checkedAt) > old).toBe(true);
    expect((await mine()).branches[0].prices.count).toBe(2);
  });

  it('refuses prices that do not fit', async () => {
    const save = (...prices: object[]) =>
      clinic.call(manager.cookie, 'put', pricesOf(clinic.lab), { prices });
    await save(item('cbc', 0)).expect(400);
    await save(item('cbc', 10.5)).expect(400);
    await save(item('cbc', 100), item('cbc', 200)).expect(400);
    // A lab does not do scans, and nothing is saved beside a wrong row.
    await save(item('cbc', 100), item('knee-mri', 100)).expect(400);
    expect(await test.model(BranchPrice).countDocuments()).toBe(0);
  });

  it('takes the same prices from a file', async () => {
    const file = await writePriceSheet(
      [{ slug: 'cbc', nameAr: 'cbc', nameEn: 'cbc' }],
      new Map([['cbc', item('cbc', 30_000)]]),
    );
    const upload = (action: string) =>
      test
        .http()
        .post(`/api/v1${pricesOf(clinic.lab)}/file/${action}`)
        .set('Cookie', manager.cookie)
        .attach('file', file, 'prices.xlsx')
        .expect(200);
    expect((await upload('check')).body.changes).toHaveLength(1);
    expect(await test.model(BranchPrice).countDocuments()).toBe(0);
    await upload('save');
    expect(await test.model(BranchPrice).countDocuments()).toBe(1);
  });

  it('keeps the hours, and a home visit fee for labs only', async () => {
    const set = (cookie: string, branchId: string) =>
      clinic
        .call(cookie, 'put', `/place/branches/${branchId}/visits`, {
          hours,
          homeCollectionFee: 5_000,
          insurers: ['تأمين تجريبي', 'تامين تجريبي'],
        })
        .expect(204);
    await set(manager.cookie, clinic.lab);
    expect((await mine()).branches[0]).toMatchObject({
      hours,
      homeCollectionFee: 5_000,
      // Two spellings of one company are kept once.
      insurers: ['تأمين تجريبي'],
    });
    const open = await test.http().get('/api/v1/insurers').expect(200);
    expect(open.body.places).toEqual(['تأمين تجريبي']);
    const scans = await clinic.addStaff('place_manager', [clinic.scans]);
    await set(scans.cookie, clinic.scans);
    const branch = await test.model(Branch).findById(clinic.scans).orFail();
    expect(branch.homeCollectionFee).toBeUndefined();
  });

  describe('people', () => {
    const add = (email: string, branchId = clinic.lab) =>
      clinic.call(manager.cookie, 'post', '/place/people', {
        name: 'منى',
        email,
        mobile: clinic.patients.newMobile(),
        branchId,
      });
    const act = (action: 'link' | 'remove', email: string) =>
      clinic.call(manager.cookie, 'post', `/place/people/${action}`, { email });

    it('adds someone for reception, who can only answer requests', async () => {
      const email = 'mona@example.com';
      const { body } = await add(email).expect(201);
      // The manager never sees the private link.
      expect(body).toEqual({ emailed: true });
      const token = test.emails.lastSecret();
      const user = await test.model(User).findOne({ email }).orFail();
      expect(user.roles).toEqual(['provider']);
      await clinic.sendInviteCode(token).expect(204);
      const { headers } = await clinic
        .acceptInvite(token, { code: test.sms.codeFor(user.workMobile!) })
        .expect(204);
      const cookie = headers['set-cookie'][0];
      await clinic.call(cookie, 'get', '/staff/bookings?tab=new').expect(200);
      await clinic.call(cookie, 'get', '/place').expect(403);

      const people = await clinic
        .call(manager.cookie, 'get', '/place/people')
        .expect(200);
      expect(people.body).toMatchObject([
        { email: manager.email, manages: true },
        { email: reception.email, manages: false },
        { email, name: 'منى', waiting: false, branchIds: [clinic.lab] },
      ]);

      await act('remove', email).expect(204);
      await clinic.call(cookie, 'get', '/staff/bookings?tab=new').expect(401);
      // Someone who left can come back.
      await add(email).expect(201);
    });

    it('sends a new link, and the old password stops', async () => {
      await act('link', reception.email).expect(200);
      expect(test.emails.sent.at(-1)!.to).toBe(reception.email);
      const signIn = await clinic.workSignIn(reception.email, staffPassword);
      expect(signIn.status).toBe(400);
    });

    it('never takes over, changes or closes another account', async () => {
      const stranger = await clinic.addStaff('provider', [clinic.scans]);
      const second = await clinic.addStaff('place_manager', [clinic.lab]);
      const team = await clinic.addStaff('admin');
      for (const { email } of [stranger, second, team, manager]) {
        await add(email).expect(409);
        await act('link', email).expect(404);
        await act('remove', email).expect(404);
      }
      await add('new@example.com', clinic.scans).expect(404);
      const user = await test
        .model(User)
        .findOne({ email: team.email })
        .orFail();
      expect(user.roles).toEqual(['admin']);

      // Nor does a closed account of the team come back under a place.
      await clinic
        .call(admin, 'post', `/admin/team/${team.id}/close`)
        .expect(204);
      await add(team.email).expect(409);
    });
  });

  it('is made by an administrator, for one place', async () => {
    const make = (branchIds: string[]) =>
      clinic.call(admin, 'put', '/admin/staff', {
        email: 'boss@example.com',
        role: 'place_manager',
        mobile: clinic.patients.newMobile(),
        branchIds,
      });
    await make([]).expect(400);
    await make([clinic.lab, clinic.scans]).expect(404);
    await make([clinic.lab]).expect(200);
    const user = await test
      .model(User)
      .findOne({ email: 'boss@example.com' })
      .orFail();
    expect(user.roles).toEqual(['place_manager', 'provider']);
    expect(user.workScreen).toBe('/place/prices');

    // A branch that opens later is theirs too.
    const { providerId } = await test
      .model(Branch)
      .findById(clinic.lab)
      .orFail();
    await clinic
      .call(admin, 'post', `/admin/places/${providerId.toString()}/branches`, {
        name: { ar: 'الدقي', en: 'Dokki' },
        address: { ar: 'شارع التحرير', en: 'Tahrir Street' },
        area: 'maadi',
        phone: '0220000001',
        latitude: 30.03,
        longitude: 31.21,
      })
      .expect(204);
    expect((await mine()).branches).toHaveLength(2);
  });
});
