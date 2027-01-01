import { randomUUID } from 'node:crypto';
import { Booking } from '../src/bookings/booking.schema.js';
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

    const list = (await call(clinic.staff, 'get', '/ops/doctor-questions'))
      .body;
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
    await call(admin, 'put', '/admin/doctors/sara-mansour/verified', {
      verified: true,
    }).expect(204);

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

    await call(cookie, 'post', '/account/delete').expect(204);
    expect(await search()).toHaveLength(1);
    const left = await call(
      clinic.staff,
      'get',
      '/ops/doctor-questions?list=answered',
    );
    expect(left.body).toHaveLength(0);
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
