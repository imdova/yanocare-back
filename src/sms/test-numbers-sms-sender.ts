import { ApiException } from '../infrastructure/http/api-error.js';
import { SmsSender } from './sms-sender.js';

/** While we test, only our own numbers get messages, so a stranger cannot spend the balance. */
export class TestNumbersSmsSender extends SmsSender {
  constructor(
    private readonly sender: SmsSender,
    private readonly allowed: readonly string[],
  ) {
    super();
  }

  async send(mobile: string, text: string): Promise<void> {
    if (!this.allowed.includes(mobile)) {
      throw new ApiException('sms_unavailable');
    }
    await this.sender.send(mobile, text);
  }
}
