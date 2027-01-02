import { HttpException, HttpStatus } from '@nestjs/common';
import type { LocalizedText } from './localized-text.js';

/** Every error this API raises on purpose: a stable code and a message in both languages. */
export const apiErrors = {
  validation_failed: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'في بيانات محتاجة تتصلح.',
      en: 'Some of the details need correcting.',
    },
  },
  not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'مش لاقيين الصفحة أو البيانات دي.',
      en: 'We could not find what you asked for.',
    },
  },
  area_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'المنطقة دي مش موجودة عندنا.',
      en: 'We do not have this area.',
    },
  },
  service_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'الخدمة دي مش موجودة.',
      en: 'This service does not exist.',
    },
  },
  campaign_exists: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الرابط ده متسجل لحملة تانية.',
      en: 'Another campaign already has this link.',
    },
  },
  service_already_open: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الخدمة دي شغالة في منطقتك، تقدر تحجزها دلوقتي.',
      en: 'This service is already open in your area. You can book it now.',
    },
  },
  sign_in_required: {
    status: HttpStatus.UNAUTHORIZED,
    message: {
      ar: 'ادخل برقم موبايلك الأول.',
      en: 'Sign in with your mobile number first.',
    },
  },
  code_invalid: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'الكود غلط. جرّب تاني.',
      en: 'That code is not right. Try again.',
    },
  },
  code_expired: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'الكود ده انتهى. اطلب كود جديد.',
      en: 'That code has expired. Ask for a new one.',
    },
  },
  code_sent_recently: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    message: {
      ar: 'بعتنالك كود من شوية. استنى دقيقة قبل ما تطلب كود جديد.',
      en: 'We sent you a code recently. Wait a minute before asking for another.',
    },
  },
  sms_unavailable: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: {
      ar: 'مش قادرين نبعت كود دلوقتي. جرّب بعد شوية.',
      en: 'We cannot send a code right now. Please try again later.',
    },
  },
  item_exists: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الكود ده مستخدم لبند تاني. اختار كود مختلف.',
      en: 'Another item already has this code. Choose a different one.',
    },
  },
  item_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'في تحليل أو أشعة مش متاحين دلوقتي. راجع طلبك.',
      en: 'One of the tests or scans is no longer available. Check your request.',
    },
  },
  side_required: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'اختار اليمين ولا الشمال للأشعة.',
      en: 'Choose right or left for the scan.',
    },
  },
  contrast_required: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'قول الأشعة بصبغة ولا من غير.',
      en: 'Say whether the scan is with contrast or without.',
    },
  },
  contrast_unknown: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'لسه مش معروف الأشعة بصبغة ولا من غير. حدّدها في البنود، أو اسأل المريض.',
      en: 'It is not clear if the scan needs contrast. Settle it in the items, or ask the patient.',
    },
  },
  safety_answers_needed: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'محتاجين إجاباتك على أسئلة الأمان الأول. حدّث الصفحة وجاوب عليها.',
      en: 'We need your answers to the safety questions first. Reload the page to answer them.',
    },
  },
  safety_review_needed: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'راجع إجابات الأمان الأول، وبعدها أكّد الميعاد.',
      en: 'Review the safety answers first, then confirm the time.',
    },
  },
  safety_draft_changed: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'المسودة اتغيرت من مكان تاني. افتح الصفحة تاني وراجعها.',
      en: 'The draft was changed somewhere else. Open the page again and check it.',
    },
  },
  safety_group_empty: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'لازم يكون فيه سؤال واحد على الأقل للرنين وللمقطعية وللصبغة.',
      en: 'MRI, CT and contrast each need at least one question.',
    },
  },
  article_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'المقال ده مش موجود.',
      en: 'This article does not exist.',
    },
  },
  article_exists: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الرابط ده متسجل لمقال تاني.',
      en: 'Another article already has this link.',
    },
  },
  article_unready: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'المقال لسه ناقصه حاجات قبل النشر.',
      en: 'The article still needs something before it is published.',
    },
  },
  article_changed: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'المقال اتغير من مكان تاني. افتح الصفحة تاني وراجعه.',
      en: 'The article was changed somewhere else. Open the page again and check it.',
    },
  },
  request_empty: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'ارفع الروشتة أو اختار بند واحد على الأقل.',
      en: 'Upload a prescription or choose at least one item.',
    },
  },
  request_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'مش لاقيين الطلب ده.',
      en: 'We could not find this request.',
    },
  },
  service_not_open: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الخدمة دي لسه مش متاحة في منطقتك.',
      en: 'This service is not open in your area yet.',
    },
  },
  file_invalid: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'الملف لازم يكون JPG أو PNG أو HEIC أو PDF.',
      en: 'The file must be a JPG, PNG, HEIC or PDF.',
    },
  },
  file_too_large: {
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    message: {
      ar: 'الملف أكبر من 10 ميجا.',
      en: 'The file is over 10 MB.',
    },
  },
  not_allowed: {
    status: HttpStatus.FORBIDDEN,
    message: {
      ar: 'الصفحة دي مش من صلاحيات حسابك.',
      en: 'Your account cannot open this page.',
    },
  },
  work_account_needed: {
    status: HttpStatus.FORBIDDEN,
    message: {
      ar: 'ادخل بإيميل الشغل الأول.',
      en: 'Sign in with your work email first.',
    },
  },
  staff_sign_in_failed: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'الإيميل أو الباسورد غلط. بعد 5 محاولات غلط، الدخول بيقف ربع ساعة.',
      en: 'The email or password is not right. After 5 wrong tries, sign-in stops for 15 minutes.',
    },
  },
  email_unavailable: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: {
      ar: 'مش قادرين نبعت إيميل دلوقتي. جرّب بعد شوية.',
      en: 'We cannot send an email right now. Please try again later.',
    },
  },
  invite_invalid: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'الرابط ده انتهى أو اتستخدم. اطلب رابط جديد من اللي بعتهولك.',
      en: 'This link has expired or was already used. Ask the person who sent it for a new one.',
    },
  },
  request_changed: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'حالة الطلب اتغيرت. حدّث الصفحة وشوف آخر وضع.',
      en: 'This request has changed. Refresh the page to see where it stands.',
    },
  },
  reason_needed: {
    status: HttpStatus.FORBIDDEN,
    message: {
      ar: 'اكتب ليه بتفتح الملف الأول.',
      en: 'Say why you are opening this file first.',
    },
  },
  request_taken: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'زميل مسك الطلب ده قبلك. حدّث الصفحة.',
      en: 'A colleague already took this request. Refresh the page.',
    },
  },
  colleague_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'الزميل ده مش في الفريق دلوقتي. اختار حد تاني.',
      en: 'This person is not in the team now. Choose someone else.',
    },
  },
  offers_not_ready: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'مفيش عروض متاحة للطلب ده دلوقتي.',
      en: 'There are no offers for this request right now.',
    },
  },
  offers_expired: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'العروض دي انتهت. اطلب أسعار جديدة.',
      en: 'These offers have expired. Ask for new prices.',
    },
  },
  offer_items_mismatch: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'العرض لازم يغطي كل بنود الطلب، وكل بند في المكان المناسب ليه.',
      en: 'The offer must cover every item in the request, each at the right kind of place.',
    },
  },
  place_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'مش لاقيين المكان ده.',
      en: 'We could not find this place.',
    },
  },
  licence_incomplete: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الفرع مش هيفتح قبل الترخيص. اكتب رقمه وتاريخ انتهاء لسه ما جاش، وارفع صورته.',
      en: 'The branch cannot open before the licence. Add its number, an end date that has not passed, and a photo of it.',
    },
  },
  doctor_licence_incomplete: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الدكتور مش هيظهر قبل الترخيص. اكتب رقمه وتاريخ انتهاء لسه ما جاش، وارفع صورته.',
      en: 'The doctor cannot be shown before the licence. Add its number, an end date that has not passed, and a photo of it.',
    },
  },
  branch_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'الفرع ده مش موجود أو ترخيصه لسه ما اتراجعش.',
      en: 'This branch does not exist, or its licence is not verified yet.',
    },
  },
  price_file_invalid: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'مقدرناش نقرا الملف. نزّل ملف الأسعار من هنا، واملاه، وارفعه زي ما هو بصيغة xlsx.',
      en: 'We could not read this file. Download the price file here, fill it in, and upload it as xlsx.',
    },
  },
  price_file_has_errors: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'في سطور محتاجة تتصلح قبل الحفظ.',
      en: 'Some rows need correcting before saving.',
    },
  },
  order_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'مش لاقيين الطلب ده.',
      en: 'We could not find this order.',
    },
  },
  slot_taken: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الميعاد ده اتحجز حالًا. اختار ميعاد تاني.',
      en: 'Someone just took this time. Choose another one.',
    },
  },
  doctor_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'مش لاقيين الدكتور ده.',
      en: 'We could not find this doctor.',
    },
  },
  appointment_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'مش لاقيين الميعاد ده.',
      en: 'We could not find this appointment.',
    },
  },
  slot_invalid: {
    status: HttpStatus.BAD_REQUEST,
    message: {
      ar: 'الميعاد ده مش مناسب. راجع اليوم والساعة.',
      en: 'This time does not fit. Check the day and the hour.',
    },
  },
  booking_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'مش لاقيين الحجز ده.',
      en: 'We could not find this booking.',
    },
  },
  too_early: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الزيارة دي لسه ميعادها ما جاش.',
      en: 'It is not the day of this visit yet.',
    },
  },
  email_taken: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الإيميل ده ليه حساب شغل بالفعل. اكتب إيميل تاني، أو كلّم يانو كير.',
      en: 'This email already has a work account. Use another one, or contact Yano Care.',
    },
  },
  name_taken: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الاسم ده موجود عندك بالفعل.',
      en: 'This name is already on your list.',
    },
  },
  person_is_busy: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'فيه طلب لسه شغال بالاسم ده. تقدر تغيّره أو تشيله لما الطلب يخلص.',
      en: 'A request with this name is still open. Change or remove it once the request is done.',
    },
  },
  too_many_people: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'وصلت لأقصى عدد أسماء. شيل اسم مش محتاجه الأول.',
      en: 'Your list is full. Remove a name you no longer need first.',
    },
  },
  consent_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'مش لاقيين الموافقة دي.',
      en: 'We could not find this consent.',
    },
  },
  order_is_coming: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'الصيدلية بتجهز الطلب أو بعتته خلاص، ومحتاجة العنوان. اسحب الموافقة بعد ما يوصلك.',
      en: 'The pharmacy is preparing or sending this order, and needs the address. Take your consent back after it arrives.',
    },
  },
  person_not_found: {
    status: HttpStatus.NOT_FOUND,
    message: {
      ar: 'مش لاقيين الشخص ده في فريق المكان.',
      en: 'We could not find this person in your team.',
    },
  },
  own_access: {
    status: HttpStatus.CONFLICT,
    message: {
      ar: 'مينفعش تغيّر صلاحيتك إنت. اطلب من مسؤول تاني.',
      en: 'You cannot change your own access. Ask another administrator.',
    },
  },
  too_many_requests: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    message: {
      ar: 'محاولات كتير. استنى دقيقة وجرّب تاني.',
      en: 'Too many attempts. Wait a minute and try again.',
    },
  },
  internal_error: {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    message: {
      ar: 'حصلت مشكلة عندنا. جرّب تاني بعد شوية.',
      en: 'Something went wrong on our side. Please try again shortly.',
    },
  },
} as const satisfies Record<
  string,
  { status: HttpStatus; message: LocalizedText }
>;

export type ApiErrorCode = keyof typeof apiErrors;

export interface ApiErrorBody {
  error: {
    code: string;
    message: LocalizedText;
    /** Names of the request fields that failed validation. */
    fields: string[];
  };
}

export function apiErrorBody(
  code: ApiErrorCode,
  fields: string[] = [],
): ApiErrorBody {
  return { error: { code, message: apiErrors[code].message, fields } };
}

export class ApiException extends HttpException {
  constructor(readonly code: ApiErrorCode) {
    super(apiErrorBody(code), apiErrors[code].status);
  }
}
