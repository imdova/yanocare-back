import { Logger } from '@nestjs/common';
import { ApiException } from '../infrastructure/http/api-error.js';
import { SmtpEmailSender } from './smtp-email-sender.js';

const mailbox = {
  host: 'smtp.test',
  port: 465,
  user: 'no-reply@yano.test',
  password: 'secret',
  siteUrl: 'https://yano.test',
};
const email = {
  to: 'someone@example.com',
  subject: 'فعّل حسابك',
  lines: ['أهلًا <b>'],
  action: { label: 'افتح', url: 'https://yano.test/activate#a"b' },
};

describe('SmtpEmailSender', () => {
  it('sends the design and a plain version', async () => {
    const sendMail = vi.fn().mockResolvedValue({});
    await new SmtpEmailSender(mailbox, { sendMail }).send(email);
    const sent = sendMail.mock.calls[0][0];
    expect(sent.from.address).toBe(mailbox.user);
    expect(sent.html).toContain('https://yano.test/brand/yano-care-email.png');
    expect(sent.html).toContain('أهلًا &lt;b&gt;');
    expect(sent.html).toContain('#a&quot;b');
    expect(sent.text).toContain(email.action.url);
  });

  it('reports a failure without the address, text or password', async () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
    const sendMail = vi.fn().mockRejectedValue(
      Object.assign(new Error('someone@example.com secret'), {
        code: 'EAUTH',
      }),
    );
    await expect(
      new SmtpEmailSender(mailbox, { sendMail }).send(email),
    ).rejects.toThrow(ApiException);
    expect(log).toHaveBeenCalledExactlyOnceWith('An email was not sent: EAUTH');
    log.mockRestore();
  });
});
