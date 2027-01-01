import { readPounds, readPriceSheet, writePriceSheet } from './price-sheet.js';

const items = [
  { slug: 'cbc', nameAr: 'صورة دم كاملة', nameEn: 'CBC' },
  { slug: 'tsh', nameAr: 'هرمون الغدة', nameEn: 'TSH' },
];

describe('price sheet', () => {
  it('reads back what it wrote, with empty rows as not offered', async () => {
    const cbc = {
      slug: 'cbc',
      price: 20_050,
      exclusions: 'السحب من البيت',
      preparation: '',
    };
    const file = await writePriceSheet(items, new Map([['cbc', cbc]]));
    const rows = await readPriceSheet(file, new Set(['cbc', 'tsh']));
    expect(rows).toEqual([
      { row: 2, slug: 'cbc', price: cbc },
      {
        row: 3,
        slug: 'tsh',
        price: { slug: 'tsh', price: null, exclusions: '', preparation: '' },
      },
    ]);
  });

  it('names rows it does not know', async () => {
    const file = await writePriceSheet(items, new Map());
    const rows = await readPriceSheet(file, new Set(['cbc']));
    expect(rows[1]).toEqual({ row: 3, slug: 'tsh', problem: 'unknown_item' });
  });

  it('refuses a file that is not a sheet', async () => {
    await expect(
      readPriceSheet(Buffer.from('hello'), new Set()),
    ).rejects.toMatchObject({ code: 'price_file_invalid' });
  });
});

describe('readPounds', () => {
  it.each([
    ['1,250', 1250],
    ['٢٠٠٫٥', 200.5],
    ['', null],
    ['0', undefined],
    ['-5', undefined],
    ['من 200', undefined],
  ])('reads "%s" as %s', (text, pounds) => {
    expect(readPounds(text)).toBe(pounds);
  });
});
