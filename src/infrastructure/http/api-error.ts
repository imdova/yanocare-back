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
