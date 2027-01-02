import type { SafetyGroup } from '../safety-questions/safety-question-set.schema.js';

/**
 * A first draft for a radiologist to change and approve. Patients never see it
 * before that.
 */
export const safetyQuestionsData: [
  group: SafetyGroup,
  textAr: string,
  textEn: string,
][] = [
  [
    'mri',
    'عندك جهاز لتنظيم ضربات القلب أو أي جهاز مزروع جوه جسمك؟',
    'Do you have a pacemaker or any other implanted device?',
  ],
  [
    'mri',
    'فيه أي معدن جوه جسمك، زي شريحة أو مسمار أو دعامة؟',
    'Is there any metal in your body, such as a plate, a screw or a stent?',
  ],
  [
    'mri',
    'دخلت شظية معدن في عينك قبل كده؟',
    'Has a piece of metal ever entered your eye?',
  ],
  [
    'mri',
    'بتتضايق من الأماكن المقفولة؟',
    'Do closed spaces make you uncomfortable?',
  ],
  ['mri', 'فيه احتمال يكون فيه حمل؟', 'Could there be a pregnancy?'],
  ['ct', 'فيه احتمال يكون فيه حمل؟', 'Could there be a pregnancy?'],
  [
    'contrast',
    'حصلك حساسية من صبغة أشعة قبل كده؟',
    'Have you ever had a reaction to scan contrast?',
  ],
  [
    'contrast',
    'عندك مشكلة في الكلى أو بتعمل غسيل كلى؟',
    'Do you have a kidney problem, or are you on dialysis?',
  ],
  ['contrast', 'بتاخد دوا للسكر؟', 'Do you take medicine for diabetes?'],
];
