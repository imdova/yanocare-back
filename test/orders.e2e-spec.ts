import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { CommissionLine } from '../src/finance/commission-line.schema.js';
import { Clinic, inDays } from './clinic.js';
import { photo } from './patient.js';
import { startTestApp, type TestApp } from './test-app.js';

/** Services that start with a form and photos: medicines and written quotes. */
describe('Medicines and written quotes (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let admin: string;
  let pharmacist: string;
  let otherPharmacist: string;
  let pharmacyId: string;

  const call = (...args: Parameters<Clinic['call']>) => clinic.call(...args);
  const send = (
    cookie: string,
    path: string,
    field: string,
    body: object,
    files: [string, Buffer][] = [],
  ) => {
    const request = test
      .http()
      .post(`/api/v1${path}`)
      .set('Cookie', cookie)
      .field(field, JSON.stringify(body));
    files.forEach(([name, file]) => request.attach(name, file, 'a.jpg'));
    return request;
  };
  const person = {
    submissionId: randomUUID(),
    patient: { relation: 'self', name: 'منى سعيد' },
    area: 'maadi',
    healthConsent: true,
    termsConsent: true,
  };
  const open = (service: string) =>
    call(admin, 'put', `/admin/service-states/${service}`, {
      state: 'pilot',
    }).expect(204);

  beforeAll(async () => {
    test = await startTestApp('orders');
    clinic = await Clinic.open(test);
    admin = (await clinic.addStaff('admin')).cookie;
    pharmacyId = await clinic.addBranch('pharmacy');
    const other = await clinic.addBranch('pharmacy');
    pharmacist = (await clinic.addStaff('provider', [pharmacyId])).cookie;
    otherPharmacist = (await clinic.addStaff('provider', [other])).cookie;
  });
  afterAll(() => test.close());

  describe('medicines', () => {
    const order = (changes: object = {}) => ({
      ...person,
      submissionId: randomUUID(),
      items: [
        { name: 'بانادول إكسترا', quantity: 2 },
        { name: 'كونكور 5', quantity: 1 },
      ],
      address: 'شارع 9، عمارة 12، الدور 3',
      deliverAt: 'now',
      substitutes: 'ask',
      ...changes,
    });
    const newOrder = async (changes: object = {}) => {
      const mobile = clinic.patients.newMobile();
      const cookie = await clinic.patients.signIn(mobile);
      const { body } = await send(
        cookie,
        '/medicine-orders',
        'order',
        order(changes),
        [['photos', photo]],
      ).expect(201);
      const path = `/medicine-orders/${body.reference}`;
      const staffPath = `/pharmacy/orders/${body.reference}`;
      const get = async () => (await call(cookie, 'get', path)).body;
      return { cookie, mobile, path, staffPath, get };
    };
    const answer = {
      lines: [
        { name: 'بانادول إكسترا', quantity: 2, price: 9_000 },
        { name: 'كونكور 5', quantity: 1, price: null },
        {
          name: 'بيسوبرولول 5',
          quantity: 1,
          price: 6_000,
          insteadOf: 'كونكور 5',
        },
      ],
      deliveryFee: 2_500,
    };
    const priced = async (changes: object = {}) => {
      const made = await newOrder(changes);
      await call(clinic.staff, 'post', `${made.staffPath}/assign`, {
        branchId: pharmacyId,
      }).expect(204);
      await call(pharmacist, 'post', `${made.staffPath}/price`, answer).expect(
        204,
      );
      return made;
    };

    it('takes no order until the service is open', async () => {
      const cookie = await clinic.patients.signIn();
      const refused = await send(cookie, '/medicine-orders', 'order', order());
      expect(refused.body.error.code).toBe('service_not_open');
      await open('medicines');
    });

    it('needs a name or a photo, and keeps one order per form', async () => {
      const cookie = await clinic.patients.signIn();
      const empty = order({ items: [] });
      await send(cookie, '/medicine-orders', 'order', empty).expect(400);
      const form = order();
      const first = await send(cookie, '/medicine-orders', 'order', form);
      const again = await send(cookie, '/medicine-orders', 'order', form);
      expect(again.body.reference).toBe(first.body.reference);
      expect(first.body.reference).toMatch(/^YM-\d{6}$/);
    });

    it('tells the pharmacy who the patient is only after the yes', async () => {
      const { cookie, mobile, path, staffPath, get } = await newOrder();
      const assign = (branchId: string) =>
        call(clinic.staff, 'post', `${staffPath}/assign`, { branchId });
      const lab = await assign(clinic.lab);
      expect(lab.body.error.code).toBe('branch_not_found');
      await assign(pharmacyId).expect(204);

      const rowFor = async (who: string, group = 'open') =>
        (
          await call(who, 'get', `/pharmacy/orders?group=${group}`).expect(200)
        ).body.orders.find((o: { reference: string }) =>
          staffPath.endsWith(o.reference),
        );
      expect(await rowFor(otherPharmacist)).toBeUndefined();
      const waiting = await rowFor(pharmacist);
      expect(waiting).toMatchObject({ patient: null, address: null });
      await call(
        pharmacist,
        'get',
        `${staffPath}/files/${waiting.files[0].id}`,
      ).expect(200);
      await call(
        otherPharmacist,
        'get',
        `${staffPath}/files/${waiting.files[0].id}`,
      ).expect(404);
      await call(otherPharmacist, 'post', `${staffPath}/price`, answer).expect(
        404,
      );
      await call(pharmacist, 'post', `${staffPath}/price`, answer).expect(204);
      expect(test.sms.last.get(mobile)).toContain('/account/orders/YM-');

      const { total } = await get();
      expect(total).toBe(17_500);
      const accept = (body: object) =>
        call(cookie, 'post', `${path}/accept`, body);
      expect((await accept({ total: 1 })).body.error.code).toBe(
        'request_changed',
      );
      await accept({ total }).expect(204);
      await accept({ total }).expect(204);
      expect((await rowFor(pharmacist, 'moving')).patient).toEqual({
        name: 'منى سعيد',
        mobile,
      });
    });

    it('leaves out another brand the patient refused', async () => {
      const { cookie, path, get } = await priced();
      const { lines } = await get();
      const swap = lines.find((l: { insteadOf: string }) => l.insteadOf);
      await call(cookie, 'post', `${path}/accept`, {
        refusedLines: [swap.id],
        total: 11_500,
      }).expect(204);
      expect((await get()).total).toBe(11_500);
    });

    it('offers no other brand to someone who said never', async () => {
      const { staffPath } = await newOrder({ substitutes: 'never' });
      await call(clinic.staff, 'post', `${staffPath}/assign`, {
        branchId: pharmacyId,
      }).expect(204);
      await call(pharmacist, 'post', `${staffPath}/price`, answer).expect(400);
    });

    it('moves one step at a time, and earns commission on delivery', async () => {
      const { cookie, path, staffPath, get } = await priced();
      await call(cookie, 'post', `${path}/accept`, { total: 17_500 });
      const step = (to: string) =>
        call(pharmacist, 'post', `${staffPath}/steps/${to}`);
      await step('delivered').expect(409);
      await step('preparing').expect(204);
      await call(cookie, 'post', `${path}/cancel`).expect(409);
      await step('on_the_way').expect(204);
      const lines = test.model(CommissionLine);
      const reference = path.split('/').at(-1);
      expect(await lines.countDocuments({ code: reference })).toBe(0);
      await step('delivered').expect(204);
      // Medicines only. The delivery fee is not ours to take a share of.
      expect(await lines.findOne({ code: reference })).toMatchObject({
        baseAmount: 15_000,
      });

      const back = { items: ['بانادول إكسترا'], reason: 'العلبة مفتوحة' };
      await call(cookie, 'post', `${path}/return`, back).expect(204);
      await call(cookie, 'post', `${path}/return`, back).expect(409);
      await call(pharmacist, 'post', `${staffPath}/return`, {
        answer: 'هنبدلها النهارده',
      }).expect(204);
      expect((await get()).return).toEqual({
        ...back,
        answer: 'هنبدلها النهارده',
      });
    });

    it('erases the address and the photos with the account', async () => {
      const { cookie, staffPath } = await newOrder();
      const before = (await readdir(test.filesDir)).length;
      await call(cookie, 'get', '/account/data').expect(200);
      await call(cookie, 'post', '/account/delete').expect(204);
      expect((await readdir(test.filesDir)).length).toBe(before - 1);
      const done = await call(
        clinic.staff,
        'get',
        '/pharmacy/orders?group=done',
      );
      expect(
        done.body.orders.find((o: { reference: string }) =>
          staffPath.endsWith(o.reference),
        ),
      ).toMatchObject({ status: 'cancelled', address: null, files: [] });
    });
  });

  describe('written quotes', () => {
    const form = (changes: object = {}) => ({
      ...person,
      submissionId: randomUUID(),
      service: 'surgeries',
      need: 'عملية مرارة بالمنظار',
      when: 'month',
      ...changes,
    });
    const quote = (changes: object = {}) => ({
      place: 'مستشفى تجريبي',
      doctor: 'د. تجربة',
      total: 4_500_000,
      includes: ['غرفة العمليات', 'التخدير'],
      excludes: [],
      validUntil: inDays(10).slice(0, 10),
      ...changes,
    });
    const newRequest = async () => {
      const cookie = await clinic.patients.signIn();
      const { body } = await send(
        cookie,
        '/quote-requests',
        'request',
        form(),
        [['reports', photo]],
      ).expect(201);
      const path = `/quote-requests/${body.reference}`;
      return { cookie, path, staffPath: `/ops${path}` };
    };

    it('takes no request until the service is open', async () => {
      const cookie = await clinic.patients.signIn();
      await send(cookie, '/quote-requests', 'request', form()).expect(409);
      await open('surgeries');
      await open('nursing-care');
    });

    it('asks for hours and days only for care at home', async () => {
      const cookie = await clinic.patients.signIn();
      const care = { type: 'nurse', hoursPerDay: 12, days: 30 };
      const ask = (changes: object) =>
        send(cookie, '/quote-requests', 'request', form(changes));
      await ask({ care }).expect(400);
      await ask({ service: 'nursing-care' }).expect(400);
      const { body } = await ask({ service: 'nursing-care', care }).expect(201);
      expect(body.care).toEqual(care);
    });

    it('goes from the request to a call about one quote', async () => {
      const { cookie, path, staffPath } = await newRequest();
      const sendQuotes = (...quotes: object[]) =>
        call(clinic.staff, 'post', `${staffPath}/quotes`, { quotes });
      await sendQuotes(quote({ validUntil: '2020-01-01' })).expect(400);
      await sendQuotes(
        quote(),
        quote({ doctor: undefined, total: 5_000_000 }),
      ).expect(204);
      const { body } = await call(cookie, 'get', path).expect(200);
      expect(body).toMatchObject({ status: 'quoted', chosenQuoteId: null });
      expect(body.quotes[1]).toMatchObject({ doctor: null, stay: null });

      const quoteId = body.quotes[0].id;
      await call(cookie, 'post', `${path}/choose`, { quoteId }).expect(204);
      await sendQuotes(quote()).expect(409);
      const chosen = await call(
        clinic.staff,
        'get',
        '/ops/quote-requests?group=chosen',
      );
      expect(chosen.body.requests[0]).toMatchObject({
        chosenQuoteId: quoteId,
        patient: { name: 'منى سعيد' },
      });
      await call(
        clinic.staff,
        'get',
        `${staffPath}/files/${chosen.body.requests[0].files[0].id}`,
      ).expect(200);
      await call(clinic.staff, 'post', `${staffPath}/called`).expect(204);
      expect(await clinic.statusOf(cookie, path)).toBe('closed');
    });

    it('keeps one patient’s request from everyone else', async () => {
      const { path } = await newRequest();
      const stranger = await clinic.patients.signIn();
      await call(stranger, 'get', path).expect(404);
      await call(stranger, 'post', `${path}/cancel`).expect(404);
      await call(pharmacist, 'get', '/ops/quote-requests').expect(403);
    });
  });
});
