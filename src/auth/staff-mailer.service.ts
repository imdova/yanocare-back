import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { EmailSender } from '../email/email-sender.js';

const invites = {
  new: {
    subject: 'فعّل حسابك على يانو كير',
    lines: [
      'اتعملك حساب شغل على يانو كير. اختار الباسورد بنفسك وادخل على طول.',
      'الرابط شغال 7 أيام ولمرة واحدة.',
    ],
    label: 'فعّل حسابي',
  },
  reset: {
    subject: 'باسورد جديد لحسابك على يانو كير',
    lines: [
      'المسؤول عن حسابك طلبلك باسورد جديد، والباسورد القديم وقف.',
      'الرابط شغال 7 أيام ولمرة واحدة.',
    ],
    label: 'اختار باسورد جديد',
  },
  forgotten: {
    subject: 'باسورد جديد لحسابك على يانو كير',
    lines: [
      'وصلنا طلب باسورد جديد لحسابك. الباسورد القديم شغال لحد ما تختار الجديد.',
      'الرابط شغال ساعة واحدة ولمرة واحدة.',
    ],
    label: 'اختار باسورد جديد',
  },
};

export interface InviteLinkResponse {
  /** Private, and given once. For sending by hand when the email fails. */
  link: string;
  emailed: boolean;
}

/** Emails about work accounts. */
@Injectable()
export class StaffMailer {
  private readonly logger = new Logger(StaffMailer.name);

  constructor(
    private readonly sender: EmailSender,
    private readonly config: ConfigService<Env, true>,
  ) {}

  get isOn(): boolean {
    return this.sender.isOn;
  }

  /** The secret is after #, so servers never log it. */
  linkOf(token: string): string {
    const site = this.config.get('SITE_URL', { infer: true });
    return new URL(`/activate#${token}`, site).href;
  }

  /** Emails the link, and gives it to the administrator who asked too. */
  async deliver(
    email: string,
    token: string,
    kind: 'new' | 'reset' = 'new',
  ): Promise<InviteLinkResponse> {
    return {
      link: this.linkOf(token),
      emailed: await this.sendLink(email, token, kind),
    };
  }

  /** False when it could not be sent, so the link can be given by hand. */
  async sendLink(
    to: string,
    token: string,
    kind: keyof typeof invites = 'new',
  ): Promise<boolean> {
    if (!this.isOn) return false;
    const { subject, lines, label } = invites[kind];
    try {
      const action = { label, url: this.linkOf(token) };
      await this.sender.send({ to, subject, lines, action });
      return true;
    } catch {
      this.logger.warn('A link to a work account was not sent');
      return false;
    }
  }

  sendCode(to: string, code: string): Promise<void> {
    return this.sender.send({
      to,
      subject: 'كود الدخول ليانو كير',
      lines: [
        'حد بيدخل على حسابك من جهاز جديد بالباسورد بتاعك. لو إنت، اكتب الكود ده. هو شغال 10 دقايق.',
        'لو مش إنت، متديش الكود لحد، وغيّر الباسورد.',
      ],
      action: { code },
    });
  }
}
