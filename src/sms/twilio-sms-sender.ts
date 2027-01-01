import { Logger } from '@nestjs/common';
import { ApiException } from '../infrastructure/http/api-error.js';
import { SmsSender } from './sms-sender.js';

export interface TwilioAccount {
  accountSid: string;
  /** An API key of its own, so it can be replaced without touching the account. */
  keySid: string;
  keySecret: string;
  /** A Messaging Service (MG...), a Twilio number, or a name such as YanoCare. */
  sender: string;
}

/** Sends through Twilio. Nothing here logs the number or the text. */
export class TwilioSmsSender extends SmsSender {
  private readonly logger = new Logger(TwilioSmsSender.name);

  constructor(
    private readonly account: TwilioAccount,
    private readonly request: typeof fetch = fetch,
  ) {
    super();
  }

  async send(mobile: string, text: string): Promise<void> {
    const { accountSid, keySid, keySecret, sender } = this.account;
    const senderField = sender.startsWith('MG')
      ? 'MessagingServiceSid'
      : 'From';
    const credentials = Buffer.from(`${keySid}:${keySecret}`);
    const problem = await this.request(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: 'POST',
        headers: { Authorization: `Basic ${credentials.toString('base64')}` },
        body: new URLSearchParams({
          To: mobile,
          Body: text,
          [senderField]: sender,
        }),
        signal: AbortSignal.timeout(10_000),
      },
    ).then(problemIn, () => 'no answer');
    if (!problem) return;
    this.logger.error(`Twilio did not take a message: ${problem}`);
    throw new ApiException('sms_unavailable');
  }
}

/** Twilio's own error number, such as 21408 for a country that is not allowed. */
async function problemIn(response: Response): Promise<string | null> {
  if (response.ok) return null;
  const body = (await response.json().catch(() => ({}))) as { code?: number };
  return `status ${response.status}, error ${body.code ?? 'unknown'}`;
}
