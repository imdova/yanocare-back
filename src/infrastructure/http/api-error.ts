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
