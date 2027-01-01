import { ApiException } from '../infrastructure/http/api-error.js';
import { EmailSender } from './email-sender.js';

/** Used until a mailbox is set. */
export class UnavailableEmailSender extends EmailSender {
  readonly isOn = false;

  send(): Promise<void> {
    return Promise.reject(new ApiException('email_unavailable'));
  }
}
