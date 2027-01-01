import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  declined: {
    ar: 'يانو كير: المكان اعتذر عن ميعادك. بندورلك على مكان تاني.',
    en: 'Yano Care: the provider cannot take your visit. We are looking for another one.',
  },
};
export type PatientMessage = keyof typeof messages;

@Injectable()
export class PatientNotifier {
  private readonly logger = new Logger(PatientNotifier.name);

  constructor(
    private readonly sms: SmsSender,
    private readonly users: UsersService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** A message that cannot be sent never undoes the change it is about. */
  async notify(
    request: LabScanRequestDocument,
    message: PatientMessage,
  ): Promise<void> {
    const { locale, reference, userId } = request;
    const site = this.config.get('SITE_URL', { infer: true });
    const path = `${locale === 'en' ? '/en' : ''}/account/requests/${reference}`;
    try {
      await this.sms.send(
        await this.users.mobileOf(userId),
        `${messages[message][locale]} ${new URL(path, site).href}`,
      );
    } catch {
      this.logger.warn(`Message "${message}" was not sent for ${reference}`);
    }
  }
}
