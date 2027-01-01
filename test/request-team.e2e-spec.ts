import { LabScanRequest } from '../src/lab-scan-requests/lab-scan-request.schema.js';
import { TeamEvent } from '../src/operations/team-event.schema.js';
import { Clinic, inDays, labSlot } from './clinic.js';
import { photo } from './patient.js';
import { startTestApp, type TestApp } from './test-app.js';

describe('Who follows a request (e2e)', () => {
  let test: TestApp;
  let clinic: Clinic;
  let sara: string;
  let omar: string;
  let omarId: string;

  beforeAll(async () => {
    test = await startTestApp('request_team');
    clinic = await Clinic.open(test);
    sara = clinic.staff;
    const added = await clinic.addStaff('operations');
    omar = added.cookie;
    const { body } = await clinic.call(sara, 'get', '/ops/team').expect(200);
    omarId = body.find((one: { name: string }) => one.name === added.email).id;
  });
  afterAll(() => test.close());

  const file = async (reference: string, cookie = sara) =>
    (await clinic.call(cookie, 'get', `/ops/requests/${reference}`).expect(200))
      .body;
  const kinds = ({ steps }: { steps: { kind: string }[] }) =>
    steps.map(({ kind }) => kind);

  it('is taken once, and found under "mine"', async () => {
    const { reference } = await clinic.newRequest({ items: [] }, [photo]);
    const path = `/ops/requests/${reference}`;
    expect(await file(reference)).toMatchObject({
      owner: null,
      nextStep: 'read_prescription',
      dueAt: expect.any(String),
    });

    await clinic.call(sara, 'post', `${path}/take`).expect(204);
    await clinic.call(sara, 'post', `${path}/take`).expect(204);
    const { body } = await clinic.call(omar, 'post', `${path}/take`);
    expect(body.error.code).toBe('request_taken');

    const references = async (cookie: string, owner: string) =>
      (
        await clinic
          .call(cookie, 'get', `/ops/requests?owner=${owner}`)
          .expect(200)
      ).body.requests.map((row: { reference: string }) => row.reference);
    expect(await references(sara, 'mine')).toContain(reference);
    expect(await references(omar, 'mine')).not.toContain(reference);
    expect(await references(omar, 'none')).not.toContain(reference);
    expect(kinds(await file(reference))).toEqual(['sent', 'taken']);
  });

  it('goes to whoever starts the work, then to a colleague', async () => {
    const { reference } = await clinic.newRequest();
    const path = `/ops/requests/${reference}`;
    await clinic
      .call(sara, 'put', `${path}/items`, { items: [{ slug: 'cbc' }] })
      .expect(204);
    expect((await file(reference)).owner.isMe).toBe(true);

    await clinic
      .call(sara, 'put', `${path}/owner`, {
        userId: omarId,
        note: 'كلمها بالليل',
      })
      .expect(204);
    const after = await file(reference, omar);
    expect(after.owner).toMatchObject({ id: omarId, isMe: true });
    expect(after.steps.at(-1)).toMatchObject({
      kind: 'handed',
      by: 'team',
      to: after.owner.name,
      note: 'كلمها بالليل',
    });
    const { body } = await clinic.call(sara, 'put', `${path}/owner`, {
      userId: '0'.repeat(24),
    });
    expect(body.error.code).toBe('colleague_not_found');
  });

  it('is free again when its owner leaves the team', async () => {
    const { reference } = await clinic.newRequest();
    const leaver = await clinic.addStaff('operations');
    await clinic
      .call(leaver.cookie, 'post', `/ops/requests/${reference}/take`)
      .expect(204);
    const admin = await clinic.addStaff('admin');
    await clinic
      .call(admin.cookie, 'post', '/admin/staff/remove', {
        email: leaver.email,
      })
      .expect(204);
    expect((await file(reference)).owner).toBeNull();
    await clinic
      .call(omar, 'post', `/ops/requests/${reference}/take`)
      .expect(204);
  });

  it('keeps a chosen deadline until the next step', async () => {
    const { cookie, reference } = await clinic.newRequest();
    const path = `/ops/requests/${reference}`;
    const dueAt = inDays(1);
    const change = (body: object) =>
      clinic.call(sara, 'put', `${path}/due`, body);
    await change({ dueAt: inDays(-1), reason: 'قديم' }).expect(400);
    await change({ dueAt }).expect(400);
    await change({ dueAt, reason: 'المريض طلب بكرة' }).expect(204);
    expect((await file(reference)).dueAt).toBe(dueAt);

    await clinic
      .call(sara, 'post', `${path}/question`, {
        question: { ar: 'ده فيتامين د؟' },
      })
      .expect(204);
    const asked = await file(reference);
    expect(asked.nextStep).toBe('call_patient');
    expect(asked.dueAt).not.toBe(dueAt);

    await clinic
      .call(cookie, 'post', `/requests/${reference}/answer`, { answer: 'yes' })
      .expect(204);
    expect((await file(reference)).steps).toMatchObject([
      { kind: 'sent', by: 'patient', name: null },
      { kind: 'due_changed', note: 'المريض طلب بكرة', dueAt },
      { kind: 'asked', note: 'ده فيتامين د؟' },
      { kind: 'taken' },
      { kind: 'answered', by: 'patient', note: 'yes' },
    ]);
  });

  it('shows the whole way from the prescription to the visit', async () => {
    const { a, reference } = await clinic.newBooking();
    expect((await file(reference)).nextStep).toBe('call_place');
    await clinic.confirm(a, labSlot).expect(204);
    const after = await file(reference);
    expect(kinds(after)).toEqual([
      'sent',
      'offers_sent',
      'taken',
      'offer_chosen',
      'visit_confirmed',
    ]);
    expect(after.steps.at(-1).code).toBe(a);
  });

  it('closes with a reason, cancels the visits and tells the patient', async () => {
    const { cookie, mobile, path, a, reference } = await clinic.newBooking();
    const close = (body: object) =>
      clinic.call(sara, 'post', `/ops${path}/close`, body);
    await close({ reason: 'other' }).expect(400);
    await close({ reason: 'patient_cancelled' }).expect(204);
    expect((await close({ reason: 'duplicate' })).body.error.code).toBe(
      'request_changed',
    );

    expect(await clinic.statusOf(cookie, path)).toBe('cancelled');
    expect(test.sms.last.get(mobile)).toContain('اتقفل');
    const after = await file(reference);
    expect(after).toMatchObject({ nextStep: null, dueAt: null });
    expect(after.steps.at(-1)).toMatchObject({
      kind: 'closed',
      note: 'patient_cancelled',
    });
    const visit = await clinic.call(sara, 'get', `/ops/visits/${a}`);
    expect(visit.body.steps.at(-1)).toMatchObject({
      kind: 'cancelled',
      by: 'team',
    });
  });

  it('keeps notes from the patient page, and erases them with the account', async () => {
    const { cookie, reference } = await clinic.newRequest();
    await clinic
      .call(sara, 'post', `/ops/requests/${reference}/notes`, {
        text: 'بترد بعد 6',
      })
      .expect(204);
    expect((await file(reference)).notes).toMatchObject([
      { text: 'بترد بعد 6' },
    ]);
    const own = await clinic.call(cookie, 'get', `/requests/${reference}`);
    expect(JSON.stringify(own.body)).not.toContain('بترد بعد 6');

    const copy = await clinic
      .call(cookie, 'get', '/account/data')
      .expect(200);
    expect(JSON.stringify(copy.body)).toContain('بترد بعد 6');
    await clinic.call(cookie, 'post', '/account/delete').expect(204);
    const { _id } = await test
      .model(LabScanRequest)
      .findOne({ reference })
      .orFail();
    expect(
      await test
        .model(TeamEvent)
        .countDocuments({ requestId: _id, text: { $exists: true } }),
    ).toBe(0);
  });

  it('is closed to patients and places', async () => {
    const { cookie, reference } = await clinic.newRequest();
    const { cookie: lab } = await clinic.addStaff('provider', [clinic.lab]);
    for (const who of [cookie, lab]) {
      await clinic.call(who, 'get', '/ops/team').expect(403);
      await clinic
        .call(who, 'post', `/ops/requests/${reference}/take`)
        .expect(403);
    }
  });
});
