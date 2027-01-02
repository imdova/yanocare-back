import { randomUUID } from 'node:crypto';
import { Booking } from '../src/bookings/booking.schema.js';
import { cairoDate } from '../src/shared/cairo-date.js';
import { Clinic, scanSlot } from './clinic.js';
import { startTestApp, type TestApp } from './test-app.js';

const at = '/admin/safety-questions';
const kneeWith = (contrast: string) => ({
  items: [{ slug: 'knee-mri', side: 'right', contrast }],
});

describe('Safety questions before a scan (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let admin: string;

  beforeAll(async () => {
    test = await startTestApp('safety');
    clinic = await Clinic.open(test);
    admin = (await clinic.addStaff('admin')).cookie;
  });
  afterAll(() => test.close());

  const get = async () =>
    (await clinic.call(admin, 'get', at).expect(200)).body;
  const approval = async (changes: object = {}) => ({
    doctorName: 'د. تجريبي',
    licenceNumber: '123',
    approvedOn: cairoDate(new Date()),
    reviewed: true,
    draftSavedAt: (await get()).draft?.savedAt ?? new Date().toISOString(),
    ...changes,
  });
  const approve = (body: object) =>
    clinic.call(admin, 'post', `${at}/approve`, body);

  /** A request for one knee MRI, with an offer waiting for the patient. */
  const offered = async (contrast = 'with') => {
    const patient = await clinic.newRequest(kneeWith(contrast));
    const path = `/requests/${patient.reference}/offers`;
    await clinic
      .call(
        clinic.staff,
        'post',
        `/ops${path}`,
        clinic.offers([clinic.scanVisit()]),
      )
      .expect(201);
    const { body } = await clinic.call(patient.cookie, 'get', path).expect(200);
    const offer = body.offers[0];
    return {
      ...patient,
      offer,
      code: `${patient.reference.replace('YC-', '')}-A`,
      accept: (safety?: object) =>
        clinic.call(
          patient.cookie,
          'post',
          `${path}/${offer.id}/accept`,
          safety && { safety },
        ),
      replies: (reply: string) => ({
        version: body.safetyVersion,
        replies: offer.safetyQuestions.map(({ id }: { id: string }) => ({
          id,
          reply,
        })),
      }),
    };
  };
  const confirm = (code: string, more: object = {}) =>
    clinic.call(clinic.staff, 'post', `/staff/bookings/${code}/confirm`, {
      slotAt: scanSlot,
      ...more,
    });

  it('shows patients nothing before a radiologist approved it', async () => {
    const { draft, approved } = await get();
    expect(approved).toBeNull();
    expect(draft.questions.length).toBeGreaterThan(5);
    const { offer, accept } = await offered();
    expect(offer.safetyQuestions).toEqual([]);
    await accept().expect(204);
    await clinic.call(clinic.staff, 'get', at).expect(403);
  });

  it('approves only the draft that was read, with every kind of scan', async () => {
    await approve(await approval({ reviewed: false })).expect(400);
    await approve(await approval({ approvedOn: '2999-01-01' })).expect(400);
    const seen = await approval();
    const { draft } = await get();
    const save = (questions: object[]) =>
      clinic.call(admin, 'put', `${at}/draft`, { questions }).expect(204);
    await save(
      draft.questions.filter(
        ({ group }: { group: string }) => group !== 'contrast',
      ),
    );
    const changed = await approve(seen).expect(409);
    expect(changed.body.error.code).toBe('safety_draft_changed');
    const empty = await approve(await approval()).expect(409);
    expect(empty.body.error.code).toBe('safety_group_empty');

    await save(draft.questions);
    await approve(await approval()).expect(204);
    const now = await get();
    expect(now.draft).toBeNull();
    expect(now.approved).toMatchObject({
      version: 1,
      approval: { doctorName: 'د. تجريبي', licenceNumber: '123' },
    });
  });

  it('asks the patient, and lets the centre read before it confirms', async () => {
    const { offer, accept, replies, code, reference, cookie } = await offered();
    const without = await offered('without');
    expect(offer.safetyQuestions.length).toBeGreaterThan(
      without.offer.safetyQuestions.length,
    );
    const missing = await accept().expect(409);
    expect(missing.body.error.code).toBe('safety_answers_needed');
    const old = { ...replies('no'), version: 99 };
    await accept(old).expect(409);
    await accept(replies('unsure')).expect(204);

    const file = await clinic
      .call(clinic.staff, 'get', `/ops/requests/${reference}`)
      .expect(200);
    expect(file.body.bookings[0]).toMatchObject({
      lines: [{ contrast: 'with' }],
      safety: { needsReview: true, reviewedAt: null },
    });
    const unread = await confirm(code).expect(409);
    expect(unread.body.error.code).toBe('safety_review_needed');
    await confirm(code, { safetyReviewed: true }).expect(204);

    const copy = await clinic.call(cookie, 'get', '/account/data').expect(200);
    expect(JSON.stringify(copy.body)).toContain('unsure');
    await clinic
      .call(cookie, 'post', `/account/requests/${reference}/withdraw-consent`)
      .expect(204);
    const kept = await test.model(Booking).findOne({ code }).orFail();
    expect(kept.safety).toBeUndefined();
  });

  it('needs no review when every answer is no', async () => {
    const { accept, replies, code } = await offered('without');
    await accept(replies('no')).expect(204);
    await confirm(code).expect(204);
  });

  it('keeps the approved version while a new draft is written', async () => {
    const { approved } = await get();
    const questions = [
      ...approved.questions,
      {
        id: randomUUID(),
        group: 'mri',
        text: { ar: 'سؤال جديد للتجربة؟', en: 'A new test question?' },
      },
    ];
    await clinic.call(admin, 'put', `${at}/draft`, { questions }).expect(204);
    const both = await get();
    expect(both.draft.version).toBe(2);
    expect(both.approved.questions).toHaveLength(questions.length - 1);
    await clinic.call(admin, 'delete', `${at}/draft`).expect(204);
    expect((await get()).draft).toBeNull();
  });

  it('gives no price while the contrast is not clear', async () => {
    const { reference } = await clinic.newRequest(kneeWith('unsure'));
    const { body } = await clinic
      .call(
        clinic.staff,
        'post',
        `/ops/requests/${reference}/offers`,
        clinic.offers([clinic.scanVisit()]),
      )
      .expect(409);
    expect(body.error.code).toBe('contrast_unknown');
  });
});
