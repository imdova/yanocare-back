import writeExcelFile from 'write-excel-file/node';
import { cairoDate } from '../shared/cairo-date.js';
import type { EntryKind, PaymentMethod } from './account-entry.schema.js';
import type { AccountFile } from './accounts.service.js';
import type { CommissionStatus } from './commission-line.schema.js';

const kinds: Record<EntryKind, string> = {
  payment: 'دفعة',
  charge: 'تسوية لينا',
  credit: 'تسوية للمكان',
};
const methods: Record<PaymentMethod, string> = {
  bank: 'تحويل بنكي',
  instapay: 'إنستاباي',
  cash: 'كاش',
  cheque: 'شيك',
};
const statuses: Record<CommissionStatus, string> = {
  due: 'مستحقة',
  paused: 'متوقفة',
  cancelled: 'اتلغت',
};

const text = (value: string) => ({ value, type: String });
const title = (value: string) => ({ value, fontWeight: 'bold' as const });
const money = (piastres: number | null) =>
  piastres === null
    ? text('')
    : { value: piastres / 100, type: Number, format: '#,##0.00' };

/** One place, one month, in Arabic. It can be sent to the place as it is. */
export function writeAccountSheet(account: AccountFile): Promise<Buffer> {
  const { month, lines, entries } = account;
  const sums: [string, number][] = [
    ['من شهور فاتت', account.opening],
    ['عمولة الشهر', account.commission],
    ['تسويات', account.adjustments],
    ['اتدفع', -account.paid],
    ['الباقي', account.balance],
    ['متوقف بسبب شكاوى (مش محسوب في الباقي)', account.paused],
  ];
  return writeExcelFile(
    [
      [title(`كشف حساب ${account.name.ar}`)],
      [text('الشهر'), text(month)],
      [],
      ...sums.map(([name, amount]) => [text(name), money(amount)]),
      [],
      [title('الزيارات اللي تمت')],
      ['رقم الزيارة', 'اليوم', 'المريض دفع', 'النسبة', 'العمولة', 'الحالة'].map(
        title,
      ),
      ...lines.map((line) => [
        text(line.code),
        text(cairoDate(new Date(line.completedAt))),
        money(line.baseAmount),
        text(line.rate === null ? '' : `${line.rate / 100}%`),
        money(line.amount),
        text(
          line.amount === null && line.status === 'due'
            ? 'مستنية النسبة'
            : statuses[line.status],
        ),
      ]),
      [],
      [title('الدفعات والتسويات')],
      ['النوع', 'اليوم', 'المبلغ', 'الطريقة', 'المرجع', 'ملاحظة'].map(title),
      ...entries
        .filter(({ voided }) => !voided)
        .map((entry) => [
          text(kinds[entry.kind]),
          text(entry.day),
          money(entry.amount),
          text(entry.method ? methods[entry.method] : ''),
          text(entry.reference ?? ''),
          text(entry.note ?? ''),
        ]),
    ],
    {
      columns: [38, 14, 16, 14, 18, 30].map((width) => ({ width })),
      rightToLeft: true,
    },
  ).toBuffer();
}
