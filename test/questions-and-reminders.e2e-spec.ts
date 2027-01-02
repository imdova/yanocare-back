import { randomUUID } from 'node:crypto';
import { Booking } from '../src/bookings/booking.schema.js';
import { DoctorAnswer } from '../src/doctor-questions/doctor-answer.schema.js';
import { RemindersService } from '../src/reminders/reminders.service.js';
import { addDays, cairoDate, cairoInstant } from '../src/shared/cairo-date.js';
import { Clinic, labSlot } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Questions to a doctor, and reminders (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let admin: string;

  const call = (...args: Parameters<Clinic['call']>) => clinic.call(...args);
  const question = (changes: object = {}) => ({
    submissionId: randomUUID(),
    specialty: 'internal',
    text: 'أنا منى من المعادي، أشرب مية قد إيه وأنا صايمة للتحليل؟',
    ageGroup: 'adult',
    healthConsent: true,
    ...changes,
  });
  const answer = {
    doctor: 'sara-mansour',
    question: 'هل شرب المية مسموح أثناء الصيام للتحليل؟',
    answer: 'المية العادية مسموحة في أغلب التحاليل، واسأل المعمل برضه.',
    isPublic: true,
  };
  const listed = async (turn: string) =>
    (
      await call(
        clinic.staff,
        'get',
        `/ops/doctor-questions?turn=${turn}`,
      ).expect(200)
    ).body.questions;
  const search = async (q = '') =>
    (await test.http().get('/api/v1/doctor-answers').query({ q }).expect(200))
      .body;

  beforeAll(async () => {
    test = await startTestApp('questions');
    clinic = await Clinic.open(test);
    admin = (await clinic.addStaff('admin')).cookie;
    await call(admin, 'put', '/admin/doctors/sara-mansour', {
      name: { ar: 'د. سارة منصور', en: 'Dr. Sara Mansour' },
      specialty: 'internal',
      rank: 'consultant',
      gender: 'female',
      about: { ar: '', en: '' },
      languages: ['ar'],
      licenceNumber: '555',
      licenceEndsOn: '2099-01-01',
    }).expect(204);
  });
  afterAll(() => test.close());

  it('takes no question until the service is open', async () => {
    const cookie = await clinic.patients.signIn();
    await call(cookie, 'post', '/doctor-questions', question()).expect(409);
    await call(admin, 'put', '/admin/service-states/ask-a-doctor', {
      state: 'pilot',
    }).expect(204);
  });

  it('publishes the edited question with a verified doctor’s answer', async () => {
    const mobile = clinic.patients.newMobile();
    const cookie = await clinic.patients.signIn(mobile);
    const form = question();
    await call(cookie, 'post', '/doctor-questions', form).expect(204);
    await call(cookie, 'post', '/doctor-questions', form).expect(204);

    const list = await listed('team');
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(mobile);
    const reply = (body: object) =>
      call(
        clinic.staff,
        'post',
        `/ops/doctor-questions/${list[0].id}/answer`,
        body,
      );
    expect((await reply(answer)).body.error.code).toBe('doctor_not_found');
    await clinic.openDoctor(admin, 'sara-mansour');

    await reply({ ...answer, isPublic: false }).expect(204);
    expect(test.sms.last.get(mobile)).toContain('/account/questions');
    expect(await search()).toHaveLength(0);
    const mine = await call(cookie, 'get', '/doctor-questions').expect(200);
    expect(mine.body[0].answer.doctor.slug).toBe('sara-mansour');

    await reply(answer).expect(204);
    const [found] = await search('الميه صيام');
    expect(found.question).toBe(answer.question);
    expect(JSON.stringify(found)).not.toContain('منى');
    expect(await search('عظام')).toHaveLength(0);
    await test.http().get(`/api/v1/doctor-answers/${found.id}`).expect(200);

    // The patient's own words go with the account. The public answer stays.
    await call(cookie, 'post', '/account/delete').expect(204);
    expect(await search()).toHaveLength(1);
    const [left] = await listed('published');
    expect(left.text).toBe(answer.question);

    const path = `/ops/doctor-questions/${left.id}`;
    const { body: file } = await call(clinic.staff, 'get', path).expect(200);
    expect(
      file.steps.map(({ kind, by }: { kind: string; by: string }) => [
        kind,
        by,
      ]),
    ).toEqual([
      ['asked', 'patient'],
      ['kept_private', 'team'],
      ['published', 'team'],
    ]);
    await call(clinic.staff, 'post', `${path}/unpublish`).expect(204);
    await call(clinic.staff, 'post', `${path}/unpublish`).expect(409);
    expect(await search()).toHaveLength(0);
    expect(await listed('private')).toHaveLength(1);
  });

  it('follows a question to the doctor and back', async () => {
    const cookie = await clinic.patients.signIn();
    await call(cookie, 'post', '/doctor-questions', question()).expect(204);
    const [{ id }] = await listed('team');
    const path = `/ops/doctor-questions/${id}`;
    const file = async () =>
      (await call(clinic.staff, 'get', path).expect(200)).body;
    expect((await file()).doctors[0]).toMatchObject({
      slug: 'sara-mansour',
      isSameSpecialty: true,
      waiting: 0,
    });
    const send = (doctor: string) =>
      call(clinic.staff, 'post', `${path}/send`, { doctor });
    await send('nobody').expect(404);
    await send('sara-mansour').expect(204);
    expect(await listed('team')).toHaveLength(0);
    expect((await listed('doctor'))[0].doctor.ar).toBe('د. سارة منصور');
    expect(await file()).toMatchObject({
      doctorSlug: 'sara-mansour',
      doctors: [{ waiting: 1 }],
    });

    await call(clinic.staff, 'post', `${path}/answer`, answer).expect(204);
    await send('sara-mansour').expect(409);
    expect(await listed('team')).toHaveLength(0);
    await test
      .model(DoctorAnswer)
      .updateMany({}, { reviewedAt: new Date('2020-01-01') });
    expect(await listed('published')).toHaveLength(0);
    expect((await listed('team'))[0]).toMatchObject({ id, needsReview: true });
  });

  it('tells the patient why nobody will answer', async () => {
    const mobile = clinic.patients.newMobile();
    const cookie = await clinic.patients.signIn(mobile);
    await call(
      cookie,
      'post',
      '/doctor-questions',
      question({ text: 'سؤال مستعجل محتاج رد دلوقتي حالًا' }),
    ).expect(204);
    // A patient who waits comes before an old answer.
    const [asked, old] = await listed('team');
    expect([asked.needsReview, old.needsReview]).toEqual([false, true]);
    const path = `/ops/doctor-questions/${asked.id}`;
    const close = (reason: string) =>
      call(clinic.staff, 'post', `${path}/close`, { reason });
    await close('because').expect(400);
    await close('urgent').expect(204);
    await close('urgent').expect(409);
    expect(test.sms.last.get(mobile)).toContain('مهم');
    await call(clinic.staff, 'post', `${path}/answer`, answer).expect(409);
    expect(test.sms.last.get(mobile)).toContain('/account/questions');
    const mine = await call(cookie, 'get', '/doctor-questions').expect(200);
    expect(mine.body[0]).toMatchObject({ closeReason: 'urgent', answer: null });
    expect(await listed('closed')).toHaveLength(1);
  });

  it('reminds a patient once, the day before a confirmed visit', async () => {
    const { mobile, a } = await clinic.newBooking();
    await clinic.confirm(a, labSlot).expect(204);
    const reminders = test.app.get(RemindersService);
    test.sms.last.clear();
    await reminders.remindTomorrow();
    expect(test.sms.last.size).toBe(0);

    const tomorrow = addDays(cairoDate(new Date()), 1);
    await test
      .model(Booking)
      .updateOne(
        { code: a },
        { 'visit.slotAt': cairoInstant(tomorrow, '00:30') },
      );
    await reminders.remindTomorrow();
    expect(test.sms.last.get(mobile)).toContain('/account/requests/');
    expect(test.sms.last.get(mobile)).not.toMatch(/CBC|تحليل/);
    test.sms.last.clear();
    await reminders.remindTomorrow();
    expect(test.sms.last.size).toBe(0);
  });
});
