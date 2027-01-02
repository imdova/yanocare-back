import { addDays, cairoDate } from '../src/shared/cairo-date.js';
import { Clinic } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('The file of a place (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let admin: string;
  const pdf = Buffer.from('%PDF-1.7 a licence');
  const today = cairoDate(new Date());
  const text = (ar: string, en: string) => ({ ar, en });
  const branch = {
    name: text('شبرا', 'Shubra'),
    area: 'shubra',
    address: text('شارع شبرا', 'Shubra Street'),
    phone: '0221111111',
    latitude: 30.1,
    longitude: 31.24,
  };

  beforeAll(async () => {
    test = await startTestApp('place_files');
    clinic = await Clinic.open(test);
    admin = (await clinic.addStaff('admin')).cookie;
  });
  afterAll(() => test.close());

  const call = (method: 'get' | 'post' | 'put', path: string, body?: object) =>
    clinic.call(admin, method, `/admin/places${path}`, body);
  const addPlace = async () =>
    (
      await call('post', '', {
        type: 'lab',
        name: text('معمل جديد', 'New lab'),
        licenceNumber: '456',
      }).expect(201)
    ).body.id as string;
  const fileOf = async (id: string) =>
    (await call('get', `/${id}`).expect(200)).body;
  const upload = (id: string, kind: string, name: string, content = pdf) =>
    test
      .http()
      .post(`/api/v1/admin/places/${id}/papers/${kind}`)
      .set('Cookie', admin)
      .attach('file', content, name);
  const missing = ({ steps }: { steps: { key: string; done: boolean }[] }) =>
    steps.filter(({ done }) => !done).map(({ key }) => key);

  it('keeps a branch closed until the licence is there', async () => {
    const id = await addPlace();
    expect(missing(await fileOf(id))).toHaveLength(7);
    await call('post', `/${id}/branches`, branch).expect(204);
    const [{ id: branchId, state }] = (await fileOf(id)).branches;
    expect(state).toBe('review');
    const open = () =>
      call('put', `/branches/${branchId}/verified`, { verified: true });
    const offered = async () =>
      (await clinic.call(clinic.staff, 'get', '/ops/branches')).body.some(
        (one: { id: string }) => one.id === branchId,
      );

    const { body } = await open().expect(409);
    expect(body.error.code).toBe('licence_incomplete');
    await upload(id, 'licence', 'licence.pdf').expect(204);
    await call('put', `/${id}`, { licenceEndsOn: addDays(today, -1) }).expect(
      204,
    );
    await open().expect(409);
    expect(await offered()).toBe(false);

    await call('put', `/${id}`, { licenceEndsOn: addDays(today, 20) }).expect(
      204,
    );
    await open().expect(204);
    expect(await offered()).toBe(true);
    expect((await fileOf(id)).branches[0].state).toBe('open');

    // Less than 30 days are left, so it is on the first page.
    const { body: tasks } = await clinic.call(
      admin,
      'get',
      '/staff/home/tasks',
    );
    expect(tasks).toContainEqual({
      key: 'licences',
      count: 1,
      since: null,
      dueAt: null,
    });

    await call('put', `/branches/${branchId}/verified`, {
      verified: false,
    }).expect(204);
    expect((await fileOf(id)).branches[0].state).toBe('closed');
  });

  it('fills the file section by section and keeps the changes', async () => {
    const id = await addPlace();
    await call('put', `/${id}`, { taxNumber: '123-456-789' }).expect(204);
    await call('put', `/${id}`, {
      contact: { name: 'منى السيد', job: 'مديرة', mobile: '01012345678' },
      legalName: 'شركة المعمل الجديد',
    }).expect(204);
    await call('put', `/${id}`, {
      contractFrom: '2027-01-01',
      contractTo: '2027-12-31',
    }).expect(204);
    await upload(id, 'tax_card', 'tax.pdf').expect(204);
    await upload(id, 'contract', 'contract.pdf').expect(204);
    await clinic
      .call(admin, 'put', `/finance/contracts/${id}`, { rate: 1200 })
      .expect(204);

    const file = await fileOf(id);
    expect(missing(file)).toEqual(['licence', 'branch', 'hours', 'prices']);
    expect(file).toMatchObject({
      taxNumber: '123456789',
      legalName: 'شركة المعمل الجديد',
      rate: 1200,
      contact: { name: 'منى السيد', mobile: '+201012345678', email: null },
      changes: expect.arrayContaining([
        expect.objectContaining({ action: 'contract_changed' }),
      ]),
    });
    await call('put', `/${id}`, { legalName: null }).expect(204);
    expect((await fileOf(id)).legalName).toBeNull();

    await call('put', `/${id}`, { taxNumber: '12' }).expect(400);
    await call('put', `/${id}`, {
      contractFrom: '2027-02-01',
      contractTo: '2027-01-01',
    }).expect(400);
  });

  it('replaces a paper, and refuses anything but photos and PDFs', async () => {
    const id = await addPlace();
    await upload(id, 'licence', 'old.pdf').expect(204);
    await upload(id, 'licence', 'ترخيص.pdf').expect(204);
    const { papers } = await fileOf(id);
    expect(papers).toMatchObject([{ kind: 'licence', name: 'ترخيص.pdf' }]);
    const opened = await call('get', `/${id}/papers/licence`).expect(200);
    expect(opened.headers['content-type']).toContain('application/pdf');
    await call('get', `/${id}/papers/contract`).expect(404);
    await upload(
      id,
      'licence',
      'page.html',
      Buffer.from('<script></script>'),
    ).expect(400);
  });

  it('changes a branch, and shows who works there', async () => {
    const id = await addPlace();
    await call('post', `/${id}/branches`, branch).expect(204);
    const branchId = (await fileOf(id)).branches[0].id as string;
    await call('put', `/branches/${branchId}`, {
      ...branch,
      area: 'maadi',
      phone: '0222222222',
    }).expect(204);
    await clinic.addStaff('provider', [branchId]);
    const { branches, people } = await fileOf(id);
    expect(branches[0]).toMatchObject({
      phone: '0222222222',
      area: { slug: 'maadi' },
    });
    expect(people).toMatchObject([{ branchIds: [branchId], waiting: false }]);
    const { body } = await call('get', '').expect(200);
    expect(body.find((row: { id: string }) => row.id === id)).toMatchObject({
      branchCount: 1,
      openCount: 0,
      reviewCount: 1,
    });
  });

  it('is for administrators only', async () => {
    await clinic.call(clinic.staff, 'get', '/admin/places').expect(403);
    await call('get', `/${'0'.repeat(24)}`).expect(404);
  });
});
