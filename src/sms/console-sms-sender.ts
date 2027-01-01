import { Injectable, Logger } from '@nestjs/common';
import { SmsSender } from './sms-sender.js';

/** Development only: prints the message instead of sending it. */
@Injectable()
export class ConsoleSmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');

  send(mobile: string, text: string): Promise<void> {
    this.logger.log(`To ${mobile}: ${text}`);
    return Promise.resolve();
  }
}
