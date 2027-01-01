import writeExcelFile from 'write-excel-file/node';
import { cairoDate } from '../shared/cairo-date.js';
import type { InterestStatus } from './service-interest.schema.js';
import type { InterestResponse } from './interest-follow-up.service.js';

const columns = [
  { title: 'الاسم', width: 26 },
  { title: 'الموبايل', width: 16 },
  { title: 'الخدمة', width: 26 },
  { title: 'المنطقة', width: 20 },
  { title: 'ساب رقمه يوم', width: 16 },
  { title: 'الحالة', width: 14 },
  { title: 'آخر ملاحظة', width: 50 },
];

const statusNames: Record<InterestStatus, string> = {
  new: 'لسه',
  called: 'كلمناه',
  booked: 'حجز',
  not_interested: 'مش مهتم',
};

/** For the team, so it is in Arabic. */
export function writeInterestSheet(rows: InterestResponse[]): Promise<Buffer> {
  return writeExcelFile(
    [
      columns.map(({ title }) => ({ value: title, fontWeight: 'bold' })),
      ...rows.map((row) =>
        [
          row.name,
          row.mobile.replace('+2', ''),
          row.service?.name.ar ?? '',
          row.area?.name.ar ?? '',
          cairoDate(row.sentAt),
          statusNames[row.status],
          row.followUps.findLast(({ note }) => note)?.note ?? '',
        ].map((value) => ({ value, type: String })),
      ),
    ],
    {
      columns: columns.map(({ width }) => ({ width })),
      rightToLeft: true,
      stickyRowsCount: 1,
    },
  ).toBuffer();
}
