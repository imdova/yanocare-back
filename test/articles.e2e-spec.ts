import { cairoDate } from '../src/shared/cairo-date.js';
import { Clinic } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

const text = (title: string) => ({
  title,
  summary: 'ملخص في سطر واحد.',
  sections: [{ heading: 'قبل الزيارة', text: 'كلام للتجربة.\n\n- بند' }],
});
const article = (changes: object = {}) => ({
  specialty: 'internal',
  ar: text('قبل سحب الدم'),
  en: null,
  writerName: 'كاتب تجريبي',
  writerJob: 'صيدلي',
  sources: [{ title: 'مصدر تجريبي', url: 'https://example.com/source' }],
  items: ['cbc'],
  ...changes,
});

describe('The medical library (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let editor: string;

  const at = '/admin/articles';
  const slug = 'before-a-blood-test';
  const call = (
    method: 'get' | 'post' | 'put' | 'delete',
    path = '',
    body?: object,
  ) => clinic.call(editor, method, at + path, body);
  const file = async () => (await call('get', `/${slug}`).expect(200)).body;
  const read = (language = 'ar') =>
    test.http().get(`/api/v1/articles/${slug}?language=${language}`);
  const approval = async (changes: object = {}) => ({
    reviewer: 'sara-mansour',
    reviewedOn: cairoDate(new Date()),
    approved: true,
    savedAt: (await file()).savedAt,
    ...changes,
  });
  const publish = async (changes: object = {}) =>
    call('post', `/${slug}/publish`, await approval(changes));

  beforeAll(async () => {
    test = await startTestApp('articles');
    clinic = await Clinic.open(test);
    editor = (await clinic.addStaff('catalogue')).cookie;
    const admin = (await clinic.addStaff('admin')).cookie;
    const doctor = (name: string) => ({
      name: { ar: name, en: name },
      specialty: 'internal',
      rank: 'consultant',
      gender: 'female',
      about: { ar: '', en: '' },
      languages: ['ar'],
      licenceNumber: '123',
      licenceEndsOn: '2099-01-01',
    });
    for (const who of ['sara-mansour', 'not-checked']) {
      await clinic
        .call(admin, 'put', `/admin/doctors/${who}`, doctor(who))
        .expect(204);
    }
    await clinic.openDoctor(admin, 'sara-mansour');
  });
  afterAll(() => test.close());

  it('keeps a draft away from patients, and says what it needs', async () => {
    await call('post', '', {
      slug,
      article: article({ sources: [] }),
    }).expect(204);
    const again = await call('post', '', { slug, article: article() });
    expect(again.body.error.code).toBe('article_exists');
    await read().expect(404);
    expect(await file()).toMatchObject({ state: 'draft', gaps: ['sources'] });
    const unready = await publish();
    expect(unready.body.error.code).toBe('article_unready');
    await clinic.call(clinic.staff, 'get', at).expect(403);
  });

  it('publishes only what a verified doctor approved', async () => {
    await call('put', `/${slug}`, article()).expect(204);
    expect((await publish({ reviewer: 'not-checked' })).status).toBe(404);
    expect((await publish({ approved: false })).status).toBe(400);
    expect((await publish({ reviewedOn: '2999-01-01' })).status).toBe(400);
    const seen = await approval();
    await call('put', `/${slug}`, article()).expect(204);
    const changed = await call('post', `/${slug}/publish`, seen).expect(409);
    expect(changed.body.error.code).toBe('article_changed');

    expect((await publish()).status).toBe(204);
    const { body } = await read().expect(200);
    expect(body).toMatchObject({
      title: 'قبل سحب الدم',
      writer: { name: 'كاتب تجريبي', job: 'صيدلي' },
      reviewer: { slug: 'sara-mansour' },
      reviewedOn: cairoDate(new Date()),
      items: [{ slug: 'cbc', kind: 'test' }],
      hasEnglish: false,
    });
    await read('en').expect(404);
    const english = await test.http().get('/api/v1/articles?language=en');
    expect(english.body).toEqual([]);
  });

  it('keeps the approved text while a new one is written', async () => {
    await call(
      'put',
      `/${slug}`,
      article({ ar: text('عنوان جديد'), en: text('New title') }),
    ).expect(204);
    expect((await file()).state).toBe('changed');
    expect((await read()).body.title).toBe('قبل سحب الدم');
    expect((await publish()).status).toBe(204);
    expect((await read()).body.title).toBe('عنوان جديد');
    expect((await read('en')).body.title).toBe('New title');
  });

  it('hides an article, and deletes only what is hidden', async () => {
    await call('delete', `/${slug}`).expect(409);
    await call('post', `/${slug}/unpublish`).expect(204);
    await read().expect(404);
    expect((await file()).state).toBe('draft');
    await call('delete', `/${slug}`).expect(204);
    await call('get', `/${slug}`).expect(404);
  });
});
