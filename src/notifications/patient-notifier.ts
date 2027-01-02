import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Types } from 'mongoose';
import { UsersService } from '../auth/users.service.js';
import type { Env } from '../config/env.schema.js';
import type { LabScanRequestDocument } from '../lab-scan-requests/lab-scan-request.schema.js';
import { SmsSender } from '../sms/sms-sender.js';

/** Other people may see a phone screen, so these never name a test or a scan. */
const messages = {
  question: {
    ar: 'يانو كير: محتاجين ردك على سؤال واحد في طلبك.',
    en: 'Yano Care: we need your answer to one question about your request.',
  },
  offers_ready: {
    ar: 'يانو كير: عروض الأسعار جاهزة.',
    en: 'Yano Care: your offers are ready.',
  },
  confirmed: {
    ar: 'يانو كير: حجزك مؤكد. الميعاد والكود هنا.',
    en: 'Yano Care: your booking is confirmed. See the time and code here.',
  },
  new_time: {
    ar: 'يانو كير: المكان اقترح ميعاد تاني لحجزك. شوفه ورد عليه.',
    en: 'Yano Care: the provider offered another time. Please see it and answer.',
  },
  order_priced: {
    ar: 'يانو كير: الصيدلية ردت على طلبك. شوف السعر ووافق عليه.',
    en: 'Yano Care: the pharmacy answered. See the price and accept it.',
  },
  order_on_the_way: {
    ar: 'يانو كير: طلبك في الطريق.',
    en: 'Yano Care: your order is on the way.',
  },
  quotes_ready: {
    ar: 'يانو كير: عروض الأسعار المكتوبة جاهزة.',
    en: 'Yano Care: your written quotes are ready.',
  },
  question_answered: {
    ar: 'يانو كير: دكتور رد على سؤالك.',
    en: 'Yano Care: a doctor answered your question.',
  },
  question_urgent: {
    ar: 'يانو كير: فيه رد مهم على سؤالك. اقراه دلوقتي.',
    en: 'Yano Care: an important reply to your question. Read it now.',
  },
  reminder: {
    ar: 'يانو كير: فاكرك بميعادك بكرة. الميعاد والتحضير هنا.',
    en: 'Yano Care: a reminder of your visit tomorrow. See the time and how to prepare.',
  },
  appointment_declined: {
    ar: 'يانو كير: العيادة اعتذرت عن ميعادك. اختار ميعاد تاني من هنا.',
    en: 'Yano Care: the clinic cannot take your appointment. Choose another time here.',
  },
  appointment_cancelled: {
    ar: 'يانو كير: العيادة لغت ميعادك. التفاصيل هنا.',
    en: 'Yano Care: the clinic cancelled your appointment. See the details here.',
  },
  closed: {
    ar: 'يانو كير: طلبك اتقفل. التفاصيل هنا.',
    en: 'Yano Care: your request was closed. See the details here.',
  },
  declined: {
    ar: 'يانو كير: المكان اعتذر عن ميعادك. بندورلك على مكان تاني.',
    en: 'Yano Care: the provider cannot take your visit. We are looking for another one.',
  },
};
export type PatientMessage = keyof typeof messages;

export interface MessageTarget {
  userId: Types.ObjectId;
  locale: 'ar' | 'en';
  /** The page that explains the message, without the language. */
  path: string;
}

@Injectable()
export class PatientNotifier {
  private readonly logger = new Logger(PatientNotifier.name);

  constructor(
    private readonly sms: SmsSender,
    private readonly users: UsersService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** About a test or scan request. */
  notify(
    { locale, reference, userId }: LabScanRequestDocument,
    message: PatientMessage,
  ): Promise<void> {
    return this.tell(
      { locale, userId, path: `/account/requests/${reference}` },
      message,
    );
  }

  /** A message that cannot be sent never undoes the change it is about. */
  async tell(
    { locale, userId, path }: MessageTarget,
    message: PatientMessage,
  ): Promise<void> {
    const site = this.config.get('SITE_URL', { infer: true });
    const url = new URL((locale === 'en' ? '/en' : '') + path, site);
    try {
      await this.sms.send(
        await this.users.mobileOf(userId),
        `${messages[message][locale]} ${url.href}`,
      );
    } catch {
      this.logger.warn(`Message "${message}" was not sent for ${path}`);
    }
  }
}
