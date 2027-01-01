import type { CareService } from '../care-services/care-service.schema.js';

/** Display order is the order of this list. */
export const careServicesData: Omit<CareService, 'order'>[] = [
  {
    slug: 'doctor-visit',
    nameAr: 'كشف دكتور',
    nameEn: 'Doctor visit',
    engine: 'appointment',
    defaultState: 'listed',
  },
  {
    slug: 'doctor-call',
    nameAr: 'مكالمة مع دكتور',
    nameEn: 'Doctor call',
    engine: 'appointment',
    defaultState: 'listed',
  },
  {
    slug: 'home-visit',
    nameAr: 'زيارة منزلية',
    nameEn: 'Doctor home visit',
    engine: 'appointment',
    defaultState: 'listed',
  },
  {
    slug: 'lab-tests',
    nameAr: 'تحاليل',
    nameEn: 'Lab tests',
    engine: 'compare',
    defaultState: 'pilot',
  },
  {
    slug: 'scans',
    nameAr: 'أشعة',
    nameEn: 'Scans',
    engine: 'compare',
    defaultState: 'pilot',
  },
  {
    slug: 'checkup-packages',
    nameAr: 'باقات فحص شامل',
    nameEn: 'Check-up packages',
    engine: 'compare',
    defaultState: 'listed',
  },
  {
    slug: 'dental-skin-beauty',
    nameAr: 'أسنان وجلدية وتجميل',
    nameEn: 'Dental, skin and beauty',
    engine: 'appointment',
    defaultState: 'listed',
  },
  {
    slug: 'medicines',
    nameAr: 'أدوية',
    nameEn: 'Medicines',
    engine: 'delivery',
    defaultState: 'listed',
  },
  {
    slug: 'surgeries',
    nameAr: 'عمليات',
    nameEn: 'Surgeries',
    engine: 'quote',
    defaultState: 'listed',
  },
  {
    slug: 'nursing-care',
    nameAr: 'تمريض ورعاية',
    nameEn: 'Nursing and care',
    engine: 'quote',
    defaultState: 'listed',
  },
  {
    slug: 'veterinary',
    nameAr: 'دكتور بيطري',
    nameEn: 'Vet',
    engine: 'appointment',
    defaultState: 'listed',
  },
  {
    slug: 'ask-a-doctor',
    nameAr: 'اسأل دكتور',
    nameEn: 'Ask a doctor',
    engine: 'content',
    defaultState: 'listed',
  },
];
