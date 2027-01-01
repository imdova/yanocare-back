import type { CatalogueItem } from '../catalogue/catalogue-item.schema.js';
import { normalizeSearchText } from '../catalogue/search-text.js';

type Row = [slug: string, nameAr: string, nameEn: string, synonyms: string];

/** Synonyms are separated by `|`. */
const tests: Row[] = [
  [
    'cbc',
    'صورة دم كاملة',
    'Complete blood count (CBC)',
    'صورة دم|cbc|blood picture',
  ],
  ['hba1c', 'سكر تراكمي', 'HbA1c', 'السكر التراكمي|تراكمي|a1c'],
  ['fasting-glucose', 'سكر صايم', 'Fasting blood glucose', 'سكر|fbs|fbg'],
  [
    'postprandial-glucose',
    'سكر بعد الأكل بساعتين',
    '2-hour postprandial glucose',
    'سكر فاطر|ppbs',
  ],
  ['random-glucose', 'سكر عشوائي', 'Random blood glucose', 'rbs'],
  [
    'lipid-profile',
    'دهون كاملة',
    'Lipid profile',
    'دهون|كوليسترول|cholesterol|ldl|hdl',
  ],
  ['triglycerides', 'دهون ثلاثية', 'Triglycerides', 'tg'],
  [
    'liver-function',
    'وظايف كبد',
    'Liver function tests',
    'وظائف كبد|كبد|lft|alt ast',
  ],
  ['alt', 'إنزيم الكبد ALT', 'ALT (SGPT)', 'انزيمات كبد|sgpt'],
  ['ast', 'إنزيم الكبد AST', 'AST (SGOT)', 'انزيمات كبد|sgot'],
  ['bilirubin', 'صفرا', 'Bilirubin', 'صفراء|بيليروبين'],
  ['albumin', 'ألبومين', 'Albumin', 'زلال الدم'],
  [
    'kidney-function',
    'وظايف كلى',
    'Kidney function tests',
    'وظائف كلى|كلى|kft|rft',
  ],
  ['creatinine', 'كرياتينين', 'Creatinine', 'كرياتنين'],
  ['urea', 'يوريا', 'Urea', 'بولينا|bun'],
  ['uric-acid', 'حمض اليوريك', 'Uric acid', 'يوريك اسيد|نقرس|املاح'],
  [
    'thyroid-function',
    'وظايف الغدة',
    'Thyroid function tests',
    'وظائف الغدة الدرقية|غدة|tft',
  ],
  ['tsh', 'هرمون الغدة TSH', 'TSH', 'غدة درقية'],
  ['free-t4', 'هرمون الغدة Free T4', 'Free T4', 'ft4'],
  ['free-t3', 'هرمون الغدة Free T3', 'Free T3', 'ft3'],
  ['vitamin-d', 'فيتامين د', 'Vitamin D', 'فيتامين دال|vit d|25 oh'],
  ['vitamin-b12', 'فيتامين ب 12', 'Vitamin B12', 'فيتامين ب12|vit b12'],
  ['ferritin', 'مخزون الحديد', 'Ferritin', 'فيريتين|حديد'],
  ['serum-iron', 'حديد في الدم', 'Serum iron', 'حديد'],
  ['calcium', 'كالسيوم', 'Calcium', 'كالسيوم كلي|ca'],
  ['magnesium', 'ماغنسيوم', 'Magnesium', 'مغنسيوم|mg'],
  ['sodium', 'صوديوم', 'Sodium', 'املاح الدم|na'],
  ['potassium', 'بوتاسيوم', 'Potassium', 'املاح الدم|k'],
  ['crp', 'بروتين سي التفاعلي', 'C-reactive protein (CRP)', 'التهاب|سي ار بي'],
  ['esr', 'سرعة ترسيب', 'ESR', 'سرعة الترسيب'],
  ['pt-inr', 'سيولة الدم', 'PT and INR', 'سيولة|بروثرومبين'],
  ['d-dimer', 'دي دايمر', 'D-dimer', 'جلطة|ddimer'],
  ['urine-analysis', 'تحليل بول', 'Urine analysis', 'بول كامل|بول'],
  ['urine-culture', 'مزرعة بول', 'Urine culture', 'مزرعة'],
  ['stool-analysis', 'تحليل براز', 'Stool analysis', 'براز'],
  [
    'h-pylori-stool',
    'جرثومة المعدة في البراز',
    'H. pylori stool antigen',
    'جرثومة|هليكوباكتر|helicobacter',
  ],
  [
    'pregnancy-blood',
    'حمل رقمي',
    'Blood pregnancy test (beta hCG)',
    'تحليل حمل|hcg|bhcg',
  ],
  ['prolactin', 'هرمون اللبن', 'Prolactin', 'برولاكتين'],
  ['psa', 'دلالات البروستاتا PSA', 'PSA', 'بروستاتا'],
  [
    'rheumatoid-factor',
    'عامل الروماتويد',
    'Rheumatoid factor',
    'روماتيزم|رماتويد|rf',
  ],
];

const scans: Row[] = [
  ['knee-mri', 'رنين على الركبة', 'Knee MRI', 'رنين مغناطيسي ركبة'],
  ['shoulder-mri', 'رنين على الكتف', 'Shoulder MRI', 'رنين مغناطيسي كتف'],
  ['ankle-mri', 'رنين على الكاحل', 'Ankle MRI', 'رنين مغناطيسي كاحل|رنين قدم'],
  ['hip-mri', 'رنين على مفصل الفخذ', 'Hip MRI', 'رنين مغناطيسي فخذ|رنين حوض'],
  ['brain-mri', 'رنين على المخ', 'Brain MRI', 'رنين مغناطيسي مخ'],
  [
    'lumbar-spine-mri',
    'رنين على الفقرات القطنية',
    'Lumbar spine MRI',
    'رنين ضهر|رنين ظهر|غضروف',
  ],
  [
    'cervical-spine-mri',
    'رنين على الفقرات العنقية',
    'Cervical spine MRI',
    'رنين رقبة|غضروف',
  ],
  ['brain-ct', 'أشعة مقطعية على المخ', 'Brain CT', 'مقطعية مخ|ct brain'],
  ['chest-ct', 'أشعة مقطعية على الصدر', 'Chest CT', 'مقطعية صدر|ct chest'],
  [
    'abdomen-pelvis-ct',
    'أشعة مقطعية على البطن والحوض',
    'Abdomen and pelvis CT',
    'مقطعية بطن|ct abdomen',
  ],
  ['sinus-ct', 'أشعة مقطعية على الجيوب الأنفية', 'Sinus CT', 'مقطعية جيوب'],
  [
    'kidney-stone-ct',
    'أشعة مقطعية على المسالك بدون صبغة',
    'CT urinary tract without contrast',
    'حصوات|مقطعية كلى',
  ],
  [
    'abdominal-ultrasound',
    'سونار على البطن',
    'Abdominal ultrasound',
    'موجات صوتية بطن|تلفزيون بطن',
  ],
  [
    'pelvic-ultrasound',
    'سونار على الحوض',
    'Pelvic ultrasound',
    'موجات صوتية حوض',
  ],
  [
    'thyroid-ultrasound',
    'سونار على الغدة الدرقية',
    'Thyroid ultrasound',
    'موجات صوتية غدة',
  ],
  [
    'breast-ultrasound',
    'سونار على الثدي',
    'Breast ultrasound',
    'موجات صوتية ثدي',
  ],
  [
    'kidney-ultrasound',
    'سونار على الكلى والمسالك',
    'Kidney and urinary tract ultrasound',
    'موجات صوتية كلى',
  ],
  [
    'pregnancy-ultrasound',
    'سونار حمل',
    'Pregnancy ultrasound',
    'موجات صوتية حمل',
  ],
  [
    'leg-vein-doppler',
    'دوبلر على أوردة الساق',
    'Leg vein Doppler',
    'دوبلر رجل|جلطة',
  ],
  [
    'echocardiogram',
    'إيكو على القلب',
    'Echocardiogram',
    'ايكو|موجات صوتية قلب|echo',
  ],
  ['chest-x-ray', 'أشعة عادية على الصدر', 'Chest X-ray', 'اكس راي صدر|xray'],
  ['knee-x-ray', 'أشعة عادية على الركبة', 'Knee X-ray', 'اكس راي ركبة|xray'],
  ['hand-x-ray', 'أشعة عادية على اليد', 'Hand X-ray', 'اكس راي ايد|xray'],
  ['mammogram', 'ماموجرام', 'Mammogram', 'اشعة ثدي|mammography'],
  ['dexa', 'قياس كثافة العظام', 'Bone density scan (DEXA)', 'هشاشة عظام|ديكسا'],
];

const needsSide = new Set([
  'knee-mri',
  'shoulder-mri',
  'ankle-mri',
  'hip-mri',
  'leg-vein-doppler',
  'knee-x-ray',
  'hand-x-ray',
]);

const toItem =
  (kind: CatalogueItem['kind']) =>
  ([slug, nameAr, nameEn, synonyms]: Row): Omit<
    CatalogueItem,
    'active' | 'includes'
  > => ({
    slug,
    kind,
    nameAr,
    nameEn,
    searchTerms: [
      ...new Set(
        [nameAr, nameEn, ...synonyms.split('|')].map(normalizeSearchText),
      ),
    ],
    needsSide: needsSide.has(slug),
  });

/** A starting list. A catalogue manager reviews it before launch. */
export const catalogueData = [
  ...tests.map(toItem('test')),
  ...scans.map(toItem('scan')),
];
