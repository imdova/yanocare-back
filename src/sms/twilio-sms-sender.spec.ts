import { Logger } from '@nestjs/common';
import { ApiException } from '../infrastructure/http/api-error.js';
import { TwilioSmsSender } from './twilio-sms-sender.js';

const account = {
  accountSid: 'AC1',
  keySid: 'SK1',
  keySecret: 'secret',
  sender: 'YanoCare',
};
const mobile = '+201012345678';

describe('TwilioSmsSender', () => {
  it.each([
    ['YanoCare', 'From'],
    ['MG123', 'MessagingServiceSid'],
  ])('sends from %s', async (sender, field) => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}'));
    const sms = new TwilioSmsSender({ ...account, sender }, request);
    await sms.send(mobile, 'كود');
    const [url, init] = request.mock.calls[0];
    expect(url).toContain('/Accounts/AC1/Messages.json');
    expect(Object.fromEntries(init!.body as URLSearchParams)).toEqual({
      To: mobile,
      Body: 'كود',
      [field]: sender,
    });
  });

  it.each([
    [
      'a refusal',
      () => Promise.resolve(Response.json({ code: 21408 }, { status: 400 })),
    ],
    ['no answer', () => Promise.reject(new Error('offline'))],
  ])('reports %s without the number, text or key', async (_, answer) => {
    const log = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
    const sms = new TwilioSmsSender(account, vi.fn(answer));
    await expect(sms.send(mobile, 'كود 123456')).rejects.toThrow(ApiException);
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/123456|2010|secret/);
    log.mockRestore();
  });
});
