import { Injectable } from '@nestjs/common';
import { ApiException } from '../infrastructure/http/api-error.js';
import { SmsSender } from './sms-sender.js';

/** Used until an SMS supplier is connected, so sign-in fails with a clear message. */
@Injectable()
export class UnavailableSmsSender extends SmsSender {
  send(): Promise<void> {
    return Promise.reject(new ApiException('sms_unavailable'));
  }
}
