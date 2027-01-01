import { Logger } from '@nestjs/common';
import { EmailSender, type Email } from './email-sender.js';

/** Prints emails for developers. Refused in production. */
export class ConsoleEmailSender extends EmailSender {
  readonly isOn = true;
  private readonly logger = new Logger(ConsoleEmailSender.name);

  send({ to, subject, action }: Email): Promise<void> {
    const important = 'code' in action ? action.code : action.url;
    this.logger.log(`To ${to}: ${subject} ${important}`);
    return Promise.resolve();
  }
}
