import type { LocalizedText } from '../infrastructure/http/localized-text.js';

interface Specialty {
  name: LocalizedText;
  /** The services whose page lists this specialty for a clinic visit. */
  services: ('doctor-visit' | 'dental-skin-beauty' | 'veterinary')[];
}

/** In the order patients see. Add a specialty here, and nowhere else in the API. */
export const specialties = {
  internal: {
    name: { ar: 'باطنة', en: 'Internal medicine' },
    services: ['doctor-visit'],
  },
  pediatrics: {
    name: { ar: 'أطفال', en: 'Pediatrics' },
    services: ['doctor-visit'],
  },
  gynecology: {
    name: { ar: 'نسا وتوليد', en: 'Obstetrics and gynecology' },
    services: ['doctor-visit'],
  },
  orthopedics: {
    name: { ar: 'عظام', en: 'Orthopedics' },
    services: ['doctor-visit'],
  },
  ophthalmology: {
    name: { ar: 'عيون', en: 'Ophthalmology' },
    services: ['doctor-visit'],
  },
  ent: {
    name: { ar: 'أنف وأذن وحنجرة', en: 'Ear, nose and throat' },
    services: ['doctor-visit'],
  },
  cardiology: {
    name: { ar: 'قلب', en: 'Cardiology' },
    services: ['doctor-visit'],
  },
  neurology: {
    name: { ar: 'مخ وأعصاب', en: 'Neurology' },
    services: ['doctor-visit'],
  },
  psychiatry: {
    name: { ar: 'نفسية', en: 'Psychiatry' },
    services: ['doctor-visit'],
  },
  urology: { name: { ar: 'مسالك', en: 'Urology' }, services: ['doctor-visit'] },
  'general-surgery': {
    name: { ar: 'جراحة عامة', en: 'General surgery' },
    services: ['doctor-visit'],
  },
  physiotherapy: {
    name: { ar: 'علاج طبيعي', en: 'Physiotherapy' },
    services: ['doctor-visit'],
  },
  dermatology: {
    name: { ar: 'جلدية', en: 'Dermatology' },
    services: ['doctor-visit', 'dental-skin-beauty'],
  },
  dentistry: {
    name: { ar: 'أسنان', en: 'Dentistry' },
    services: ['dental-skin-beauty'],
  },
  cosmetic: {
    name: { ar: 'تجميل', en: 'Cosmetic medicine' },
    services: ['dental-skin-beauty'],
  },
  veterinary: {
    name: { ar: 'بيطري', en: 'Veterinary' },
    services: ['veterinary'],
  },
} as const satisfies Record<string, Specialty>;

export type SpecialtySlug = keyof typeof specialties;
export const specialtySlugs = Object.keys(specialties) as SpecialtySlug[];

/** clinic - at the clinic. call - the doctor phones. home - the doctor comes. */
export const visitTypes = ['clinic', 'call', 'home'] as const;
export type VisitType = (typeof visitTypes)[number];

/** The services a visit belongs to. One of them must be open to book it. */
export function servicesOf(
  type: VisitType,
  specialty: SpecialtySlug,
): string[] {
  if (type === 'call') return ['doctor-call'];
  if (type === 'home') {
    return specialty === 'veterinary' ? ['veterinary'] : ['home-visit'];
  }
  return [...specialties[specialty].services];
}
