import { Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { ApiException } from '../infrastructure/http/api-error.js';
import { EmailSender, type Email } from './email-sender.js';
import { toHtml, toText } from './email-template.js';

export interface Mailbox {
  host: string;
  port: number;
  user: string;
  password: string;
  siteUrl: string;
}

/** Sends from our own mailbox. Nothing here logs the address or the text. */
export class SmtpEmailSender extends EmailSender {
  readonly isOn = true;
  private readonly logger = new Logger(SmtpEmailSender.name);
  private readonly transport: Pick<Transporter, 'sendMail'>;

  constructor(
    private readonly mailbox: Mailbox,
    transport?: Pick<Transporter, 'sendMail'>,
  ) {
    super();
    const { host, port, user, password } = mailbox;
    this.transport =
      transport ??
      createTransport({
        host,
        port,
        // 465 is encrypted from the start, and any other port must switch to it.
        secure: port === 465,
        requireTLS: port !== 465,
        auth: { user, pass: password },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
  }

  async send(email: Email): Promise<void> {
    try {
      await this.transport.sendMail({
        from: { name: 'Yano Care', address: this.mailbox.user },
        to: email.to,
        subject: email.subject,
        text: toText(email),
        html: toHtml(email, this.mailbox.siteUrl),
      });
    } catch (error) {
      const { code = 'unknown' } = error as { code?: string };
      this.logger.error(`An email was not sent: ${code}`);
      throw new ApiException('email_unavailable');
    }
  }
}
