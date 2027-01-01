import { ApiException } from '../infrastructure/http/api-error.js';
import { TestNumbersSmsSender } from './test-numbers-sms-sender.js';

describe('TestNumbersSmsSender', () => {
  const supplier = { send: vi.fn().mockResolvedValue(undefined) };
  const sms = new TestNumbersSmsSender(supplier, ['+201012345678']);

  it('sends to a test number', async () => {
    await sms.send('+201012345678', 'كود');
    expect(supplier.send).toHaveBeenCalledExactlyOnceWith(
      '+201012345678',
      'كود',
    );
  });

  it('never reaches the supplier for any other number', async () => {
    supplier.send.mockClear();
    await expect(sms.send('+201112345678', 'كود')).rejects.toThrow(
      ApiException,
    );
    expect(supplier.send).not.toHaveBeenCalled();
  });
});
