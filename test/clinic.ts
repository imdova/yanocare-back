import { Types } from 'mongoose';
import { Area } from '../src/areas/area.schema.js';
import { StaffAccountsService } from '../src/auth/staff-accounts.service.js';
import { isPlaceRole, type StaffRole } from '../src/auth/staff-roles.js';
import { User } from '../src/auth/user.schema.js';
import { Branch } from '../src/providers/branch.schema.js';
import {
  Provider,
  type ProviderType,
} from '../src/providers/provider.schema.js';
import { Patients, requestForm } from './patient.js';
import type { TestApp } from './test-app.js';

const day = 24 * 60 * 60 * 1000;
export const inDays = (days: number) =>
  new Date(Date.now() + days * day).toISOString();
export const labSlot = inDays(2);
export const scanSlot = inDays(3);

export const staffPassword = 'a test phrase';

/** A lab, a scan centre, staff, and a patient's way from request to booking. */
export class Clinic {
  readonly patients: Patients;
  staff: string;
  lab: string;
  scans: string;
  unverified: string;

  private constructor(private readonly test: TestApp) {
    this.patients = new Patients(test);
  }

  static async open(test: TestApp): Promise<Clinic> {
    const clinic = new Clinic(test);
    clinic.staff = (await clinic.addStaff('operations')).cookie;
    clinic.lab = await clinic.addBranch('lab');
    clinic.scans = await clinic.addBranch('scan_centre');
    clinic.unverified = await clinic.addBranch('lab', false);
    return clinic;
  }

  call = (
    cookie: string,
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    body?: object,
  ) =>
    this.test.http()[method](`/api/v1${path}`).set('Cookie', cookie).send(body);

  /** A work account that has used its private link. Only places have a mobile. */
  async addStaff(role: StaffRole, branches: string[] = []) {
    const mobile = this.patients.newMobile();
    const email = `staff-${mobile.slice(-8)}@example.com`;
    const isPlace = isPlaceRole(role);
    const token = await this.test.app
      .get(StaffAccountsService, { strict: false })
      .save({
        email,
        role,
        workScreen: '/staff',
        branchIds: branches.map((id) => new Types.ObjectId(id)),
        ...(isPlace && { mobile }),
      });
    if (isPlace) await this.sendInviteCode(token).expect(204);
    const { headers } = await this.acceptInvite(token, {
      code: isPlace ? this.test.sms.codeFor(mobile) : undefined,
    }).expect(204);
    const { _id } = await this.test.model(User).findOne({ email }).orFail();
    return {
      id: _id.toString(),
      email,
      mobile,
      cookie: headers['set-cookie'][0],
    };
  }

  sendInviteCode = (token: string) =>
    this.test.http().post('/api/v1/auth/staff/invite/code').send({ token });

  acceptInvite = (token: string, changes: object = {}) =>
    this.test
      .http()
      .post('/api/v1/auth/staff/invite/accept')
      .send({ token, password: staffPassword, ...changes });

  workSignIn = (
    email: string,
    password = staffPassword,
    changes: { code?: string; device?: string } = {},
  ) =>
    this.test
      .http()
      .post('/api/v1/auth/staff/sign-in')
      .set('Cookie', changes.device ?? '')
      .send({ email, password, code: changes.code });

  /** Uploads a licence, and shows the doctor to patients. */
  async openDoctor(admin: string, slug: string) {
    await this.test
      .http()
      .post(`/api/v1/admin/doctor-files/${slug}/licence`)
      .set('Cookie', admin)
      .attach('file', Buffer.from('%PDF-1.7 a licence'), 'licence.pdf')
      .expect(204);
    await this.call(admin, 'put', `/admin/doctors/${slug}/verified`, {
      verified: true,
    }).expect(204);
  }

  async addBranch(type: ProviderType, verified = true) {
    const area = await this.test
      .model(Area)
      .findOne({ slug: 'maadi' })
      .orFail();
    const provider = await this.test.model(Provider).create({
      nameAr: 'مكان تجريبي',
      nameEn: 'Test place',
      type,
      licenceNumber: '123',
    });
    const branch = await this.test.model(Branch).create({
      providerId: provider._id,
      areaId: area._id,
      nameAr: 'المعادي',
      nameEn: 'Maadi',
      addressAr: 'شارع 9',
      addressEn: 'Street 9',
      latitude: 29.96,
      longitude: 31.25,
      phone: '0220000000',
      verified,
    });
    return branch._id.toString();
  }

  labVisit = (changes: object = {}) => ({
    branchId: this.lab,
    slotAt: labSlot,
    lines: [
      { slug: 'cbc', price: 20_000 },
      { slug: 'vitamin-d', price: 65_000 },
    ],
    preparation: { ar: 'صيام 8 ساعات' },
    ...changes,
  });

  scanVisit = (changes: object = {}) => ({
    branchId: this.scans,
    slotAt: scanSlot,
    lines: [{ slug: 'knee-mri', side: 'right', price: 190_000 }],
    exclusions: { ar: 'الصبغة' },
    ...changes,
  });

  offers = (visits: object[] = [this.labVisit(), this.scanVisit()]) => ({
    expiresAt: inDays(1),
    offers: [{ distanceKm: 1.2, visits }],
  });

  newRequest = async (changes: object = {}, photos: Buffer[] = []) => {
    const mobile = this.patients.newMobile();
    const cookie = await this.patients.signIn(mobile);
    const { body } = await this.patients
      .submit(cookie, requestForm(changes), photos)
      .expect(201);
    return { cookie, mobile, reference: body.reference as string };
  };

  newBooking = async (changes: object = {}) => {
    const patient = await this.newRequest(changes);
    const path = `/requests/${patient.reference}`;
    const sent = await this.call(
      this.staff,
      'post',
      `/ops${path}/offers`,
      this.offers(),
    ).expect(201);
    const offerId = sent.body.offers[0].id as string;
    await this.call(
      patient.cookie,
      'post',
      `${path}/offers/${offerId}/accept`,
    ).expect(204);
    const number = patient.reference.replace('YC-', '');
    return { ...patient, path, offerId, a: `${number}-A`, b: `${number}-B` };
  };

  confirm = (code: string, slotAt: string) =>
    this.call(this.staff, 'post', `/staff/bookings/${code}/confirm`, {
      slotAt,
    });

  statusOf = async (cookie: string, path: string): Promise<string> =>
    (await this.call(cookie, 'get', path).expect(200)).body.status;
}
