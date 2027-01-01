import type { Area } from '../areas/area.schema.js';

/** Cairo at launch. Add another city by adding rows with its own `city` value. */
export const areasData: Pick<Area, 'slug' | 'nameAr' | 'nameEn' | 'city'>[] = [
  {
    slug: 'nasr-city',
    nameAr: 'مدينة نصر',
    nameEn: 'Nasr City',
    city: 'cairo',
  },
  {
    slug: 'heliopolis',
    nameAr: 'مصر الجديدة',
    nameEn: 'Heliopolis',
    city: 'cairo',
  },
  { slug: 'new-cairo', nameAr: 'التجمع', nameEn: 'New Cairo', city: 'cairo' },
  { slug: 'maadi', nameAr: 'المعادي', nameEn: 'Maadi', city: 'cairo' },
  { slug: 'downtown', nameAr: 'وسط البلد', nameEn: 'Downtown', city: 'cairo' },
  { slug: 'shubra', nameAr: 'شبرا', nameEn: 'Shubra', city: 'cairo' },
  { slug: 'zamalek', nameAr: 'الزمالك', nameEn: 'Zamalek', city: 'cairo' },
  {
    slug: 'garden-city',
    nameAr: 'جاردن سيتي',
    nameEn: 'Garden City',
    city: 'cairo',
  },
  {
    slug: 'old-cairo',
    nameAr: 'مصر القديمة',
    nameEn: 'Old Cairo',
    city: 'cairo',
  },
  { slug: 'abbassia', nameAr: 'العباسية', nameEn: 'Abbassia', city: 'cairo' },
  {
    slug: 'hadayek-el-kobba',
    nameAr: 'حدايق القبة',
    nameEn: 'Hadayek El Kobba',
    city: 'cairo',
  },
  {
    slug: 'el-zeitoun',
    nameAr: 'الزيتون',
    nameEn: 'El Zeitoun',
    city: 'cairo',
  },
  {
    slug: 'el-matareya',
    nameAr: 'المطرية',
    nameEn: 'El Matareya',
    city: 'cairo',
  },
  { slug: 'ain-shams', nameAr: 'عين شمس', nameEn: 'Ain Shams', city: 'cairo' },
  { slug: 'el-marg', nameAr: 'المرج', nameEn: 'El Marg', city: 'cairo' },
  { slug: 'el-salam', nameAr: 'السلام', nameEn: 'El Salam', city: 'cairo' },
  { slug: 'mokattam', nameAr: 'المقطم', nameEn: 'Mokattam', city: 'cairo' },
  { slug: 'basateen', nameAr: 'البساتين', nameEn: 'Basateen', city: 'cairo' },
  {
    slug: 'dar-el-salam',
    nameAr: 'دار السلام',
    nameEn: 'Dar El Salam',
    city: 'cairo',
  },
  { slug: 'helwan', nameAr: 'حلوان', nameEn: 'Helwan', city: 'cairo' },
  { slug: 'madinaty', nameAr: 'مدينتي', nameEn: 'Madinaty', city: 'cairo' },
  { slug: 'el-shorouk', nameAr: 'الشروق', nameEn: 'El Shorouk', city: 'cairo' },
  { slug: 'badr', nameAr: 'بدر', nameEn: 'Badr', city: 'cairo' },
];
