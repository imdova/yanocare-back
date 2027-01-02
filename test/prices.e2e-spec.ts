import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { LabScanRequest } from '../src/lab-scan-requests/lab-scan-request.schema.js';
import { BranchPrice } from '../src/prices/branch-price.schema.js';
import { writePriceSheet } from '../src/prices/price-sheet.js';
import { Clinic } from './clinic.js';
import { photo } from './patient.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Price lists (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;

  const hours = { opensAt: '00:00', closesAt: '23:59', closedDays: [] };
  const path = (branchId: string, action: string) =>
    `/api/v1/ops/price-lists/${branchId}/prices/${action}`;

  /** Prices are in pounds, as people type them. */
  const sheet = (prices: Record<string, number | null>) =>
    writePriceSheet(
      Object.keys(prices).map((slug) => ({ slug, nameAr: slug, nameEn: slug })),
      new Map(
        Object.entries(prices).map(([slug, pounds]) => [
          slug,
          {
            slug,
            price: pounds && pounds * 100,
            exclusions: '',
            preparation: slug === 'vitamin-d' ? 'من غير صيام' : '',
          },
        ]),
      ),
    );
  const upload = async (
    branchId: string,
    action: 'check' | 'save',
    prices: Record<string, number | null>,
  ) =>
    test
      .http()
      .post(path(branchId, `file/${action}`))
      .set('Cookie', clinic.staff)
      .attach('file', await sheet(prices), 'prices.xlsx');
  const openBranch = (branchId: string, homeCollectionFee: number | null) =>
    clinic
      .call(clinic.staff, 'put', `/ops/price-lists/${branchId}/visits`, {
        hours,
        homeCollectionFee,
        insurers: [],
      })
      .expect(204);
  const todaysPrices = (branchId: string) =>
    test
      .model(BranchPrice)
      .find({ branchId: new Types.ObjectId(branchId), validTo: null })
      .lean();

  beforeAll(async () => {
    test = await startTestApp('prices');
    clinic = await Clinic.open(test);
    await openBranch(clinic.lab, null);
    await openBranch(clinic.scans, null);
  });
  beforeEach(async () => {
    await test.model(BranchPrice).deleteMany({});
  });
  afterAll(() => test.close());

  it('checks a file before saving it, and keeps the history', async () => {
    const first = await upload(clinic.lab, 'check', { cbc: 200, tsh: null });
    expect(first.body).toMatchObject({
      changes: [{ slug: 'cbc', from: null, to: 20_000 }],
      problems: [],
    });
    expect(await todaysPrices(clinic.lab)).toHaveLength(0);

    const saved = await upload(clinic.lab, 'save', { cbc: 200, tsh: 90 });
    expect(saved.body.changes).toHaveLength(2);
    const second = await upload(clinic.lab, 'save', { cbc: 250, tsh: null });
    expect(second.body.changes).toMatchObject([
      { slug: 'cbc', from: 20_000, to: 25_000 },
      { slug: 'tsh', from: 9_000, to: null },
    ]);
    expect(await todaysPrices(clinic.lab)).toMatchObject([
      { slug: 'cbc', price: 25_000 },
    ]);
    expect(await test.model(BranchPrice).countDocuments()).toBe(3);
  });

  it('saves nothing while a row is wrong', async () => {
    const { body, status } = await upload(clinic.lab, 'save', {
      cbc: 200,
      'knee-mri': 900,
    });
    expect(status).toBe(400);
    expect(body.error.code).toBe('price_file_has_errors');
    expect(await todaysPrices(clinic.lab)).toHaveLength(0);
    const checked = await upload(clinic.lab, 'check', { 'knee-mri': 900 });
    expect(checked.body.problems).toEqual([
      { row: 2, slug: 'knee-mri', problem: 'unknown_item' },
    ]);
  });

  it('gives staff a file to fill in, and nobody else', async () => {
    await test
      .http()
      .get(path(clinic.lab, 'file'))
      .set('Cookie', clinic.staff)
      .expect(200)
      .expect('Content-Type', /spreadsheetml/);
    const patient = await clinic.patients.signIn();
    await clinic
      .call(patient, 'get', `/ops/price-lists/${clinic.lab}/prices/file`)
      .expect(403);
  });

  it('shows a price range for verified places only', async () => {
    const range = async () =>
      (await test.http().get('/api/v1/catalogue/items/cbc/prices').expect(200))
        .body.range;
    expect(await range()).toBeNull();
    await upload(clinic.unverified, 'save', { cbc: 50 });
    expect(await range()).toBeNull();
    await upload(clinic.lab, 'save', { cbc: 200 });
    expect(await range()).toEqual({ places: 1, from: 20_000, to: 20_000 });
  });

  it('answers a request chosen by name at once', async () => {
    await upload(clinic.lab, 'save', { cbc: 200, 'vitamin-d': 650 });
    await upload(clinic.scans, 'save', { 'knee-mri': 1900 });
    const { cookie, reference } = await clinic.newRequest();
    const { body } = await clinic
      .call(cookie, 'get', `/requests/${reference}/offers`)
      .expect(200);
    expect(body.offers).toHaveLength(1);
    expect(body.offers[0]).toMatchObject({
      total: 275_000,
      availableItems: 3,
      itemCount: 3,
    });
    expect(body.offers[0].visits[0].preparation.ar).toBe('من غير صيام');
    await clinic
      .call(
        cookie,
        'post',
        `/requests/${reference}/offers/${body.offers[0].id}/accept`,
      )
      .expect(204);
    expect(await clinic.statusOf(cookie, `/requests/${reference}`)).toBe(
      'accepted',
    );
  });

  it('shows each branch, and lets the team type and confirm prices', async () => {
    const lab = `/ops/price-lists/${clinic.lab}`;
    const ops = (method: 'get' | 'post' | 'put', at: string, body?: object) =>
      clinic.call(clinic.staff, method, at, body);
    const cbc = { slug: 'cbc', exclusions: '', preparation: '' };
    await ops('put', `${lab}/prices`, {
      prices: [{ ...cbc, price: 20_000 }],
    }).expect(200);
    await ops('put', `${lab}/prices`, {
      prices: [{ ...cbc, price: 25_000 }],
    }).expect(200);
    await ops('put', `${lab}/prices`, {
      prices: [{ ...cbc, price: null }],
    }).expect(200);
    const changes = (await ops('get', `${lab}/changes`).expect(200)).body;
    expect(changes).toMatchObject([
      { slug: 'cbc', from: 25_000, to: null, by: { by: 'team' } },
      { slug: 'cbc', from: 20_000, to: 25_000, by: { by: 'team' } },
      { slug: 'cbc', from: null, to: 20_000, by: { by: 'team' } },
    ]);

    await upload(clinic.lab, 'save', { cbc: 200 });
    await test
      .model(BranchPrice)
      .updateMany({}, { checkedAt: new Date('2026-01-01') });
    const oldTask = async () =>
      (await ops('get', '/staff/home').expect(200)).body.tasks.find(
        ({ key }: { key: string }) => key === 'prices',
      ).count;
    expect(await oldTask()).toBe(1);
    await ops('post', `${lab}/prices/confirm`).expect(204);
    expect(await oldTask()).toBe(0);
    const branch = (await ops('get', lab).expect(200)).body;
    expect(branch).toMatchObject({ isOpen: true, prices: { count: 1 } });
    expect(branch.itemCount).toBeGreaterThan(1);
  });

  it('compares one item across places, for the team only', async () => {
    const second = await clinic.addBranch('lab');
    const old = await clinic.addBranch('lab');
    await upload(old, 'save', { cbc: 50 });
    await test
      .model(BranchPrice)
      .updateMany({}, { checkedAt: new Date('2026-01-01') });
    await upload(clinic.lab, 'save', { cbc: 200 });
    await upload(second, 'save', { cbc: 300 });
    await upload(clinic.unverified, 'save', { cbc: 900 });
    const one = await clinic
      .call(clinic.staff, 'get', '/ops/priced-items/cbc')
      .expect(200);
    expect(one.body).toMatchObject({
      places: 2,
      prices: { lowest: 20_000, middle: 25_000, highest: 30_000 },
      offers: [
        { price: 5_000, hidden: 'old' },
        { price: 20_000, hidden: null },
        { price: 30_000, hidden: null },
        { price: 90_000, hidden: 'closed' },
      ],
    });
    expect(one.body.changes).toHaveLength(4);
    const all = await clinic
      .call(clinic.staff, 'get', '/ops/priced-items')
      .expect(200);
    expect(
      all.body.find(({ slug }: { slug: string }) => slug === 'tsh'),
    ).toMatchObject({ places: 0, prices: null });
    const manager = (await clinic.addStaff('place_manager', [clinic.lab]))
      .cookie;
    await clinic.call(manager, 'get', '/ops/priced-items').expect(403);
    await clinic.call(manager, 'get', '/ops/priced-items/cbc').expect(403);
    await clinic
      .call(manager, 'get', `/ops/price-lists/${clinic.lab}`)
      .expect(403);
  });

  it('says what a place does and when, but not its prices', async () => {
    await upload(clinic.lab, 'save', { cbc: 217, tsh: 93 });
    const { body } = await test
      .http()
      .get(`/api/v1/places/${clinic.lab}`)
      .expect(200);
    expect(body).toMatchObject({ hours, homeCollectionFee: null });
    expect(body.items.sort()).toEqual(['cbc', 'tsh']);
    expect(JSON.stringify(body)).not.toMatch(/21700|9300|price/i);
  });

  it('gives the price of the place the patient started from', async () => {
    const other = await clinic.addBranch('lab');
    await openBranch(other, null);
    const near = await clinic.addBranch('lab');
    await openBranch(near, null);
    await upload(clinic.lab, 'save', { cbc: 100 });
    await upload(near, 'save', { cbc: 150 });
    await upload(other, 'save', { cbc: 300 });
    const ask = async (changes: object) => {
      const { reference } = await clinic.newRequest({
        items: [{ slug: 'cbc' }],
        ...changes,
      });
      const { body } = await clinic
        .call(clinic.staff, 'get', `/ops/requests/${reference}`)
        .expect(200);
      return body;
    };
    const wanted = await ask({ place: other });
    expect(wanted.wantedPlace.provider.ar).toBe('مكان تجريبي');
    const totals = (file: { offers: { offers: { total: number }[] } }) =>
      file.offers.offers.map(({ total }) => total);
    expect(totals(wanted)).toContain(30_000);
    const usual = await ask({});
    expect(usual.wantedPlace).toBeNull();
    expect(totals(usual)).not.toContain(30_000);
  });

  it('leaves it to a person when something is missing', async () => {
    await upload(clinic.lab, 'save', { cbc: 200 });
    await upload(clinic.scans, 'save', { 'knee-mri': 1900 });
    const status = async (changes: object, photos: Buffer[] = []) => {
      const { cookie, reference } = await clinic.newRequest(changes, photos);
      return clinic.statusOf(cookie, `/requests/${reference}`);
    };
    // No price for vitamin D.
    expect(await status({})).toBe('submitted');
    const cbc = { items: [{ slug: 'cbc' }] };
    expect(await status(cbc)).toBe('quoted');
    // A prescription is read by a person.
    expect(await status(cbc, [photo])).toBe('submitted');
    // This lab does not visit homes.
    const home = { homeCollection: true, homeAddress: 'شارع 9، عمارة 3' };
    expect(await status({ ...cbc, ...home })).toBe('submitted');
    // Nobody checked this price for a long time.
    await test
      .model(BranchPrice)
      .updateMany({}, { checkedAt: new Date('2026-01-01') });
    expect(await status(cbc)).toBe('submitted');
  });

  it('suggests offers to operations, and refreshes expired ones', async () => {
    await upload(clinic.lab, 'save', { cbc: 200 });
    const cbc = { items: [{ slug: 'cbc' }], submissionId: randomUUID() };
    const photoRequest = await clinic.newRequest(cbc, [photo]);
    const suggested = await clinic
      .call(
        clinic.staff,
        'get',
        `/ops/requests/${photoRequest.reference}/suggested-offers`,
      )
      .expect(200);
    await clinic
      .call(
        clinic.staff,
        'post',
        `/ops/requests/${photoRequest.reference}/offers`,
        suggested.body,
      )
      .expect(201);

    const { cookie, reference } = await clinic.newRequest({
      items: [{ slug: 'cbc' }],
    });
    await test
      .model(LabScanRequest)
      .updateOne({ reference }, { offersExpireAt: new Date() });
    await clinic
      .call(cookie, 'post', `/requests/${reference}/offers/refresh`)
      .expect(204);
    expect(await clinic.statusOf(cookie, `/requests/${reference}`)).toBe(
      'quoted',
    );
  });
});
