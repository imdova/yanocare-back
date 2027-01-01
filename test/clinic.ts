import { Area } from '../src/areas/area.schema.js';
import { User, type UserRole } from '../src/auth/user.schema.js';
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
    method: 'get' | 'post' | 'put',
    path: string,
    body?: object,
  ) =>
    this.test.http()[method](`/api/v1${path}`).set('Cookie', cookie).send(body);

  async addStaff(role: UserRole, branchIds: string[] = []) {
    const mobile = this.patients.newMobile();
    const cookie = await this.patients.signIn(mobile);
    await this.test
      .model(User)
      .updateOne({ mobile }, { roles: [role], branchIds });
    await this.call(cookie, 'post', '/auth/staff/password', {
      password: staffPassword,
    }).expect(204);
    return { mobile, cookie };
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

  newBooking = async () => {
    const patient = await this.newRequest();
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
