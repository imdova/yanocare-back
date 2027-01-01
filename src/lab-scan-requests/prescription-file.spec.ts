import { detectPrescriptionType } from './prescription-file.js';

describe('detectPrescriptionType', () => {
  it.each([
    ['image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xe0])],
    ['image/png', Buffer.from('\x89PNG\r\n\x1a\n....', 'latin1')],
    ['application/pdf', Buffer.from('%PDF-1.7')],
    ['image/heic', Buffer.from('\0\0\0\x18ftypheic', 'latin1')],
    [null, Buffer.from('<html><script>')],
    [null, Buffer.alloc(0)],
  ])('reads %s', (type, content) => {
    expect(detectPrescriptionType(content)).toBe(type);
  });
});
