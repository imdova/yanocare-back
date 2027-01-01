import { readSheet } from 'read-excel-file/node';
import writeExcelFile from 'write-excel-file/node';
import { ApiException } from '../infrastructure/http/api-error.js';

export interface SheetItem {
  slug: string;
  nameAr: string;
  nameEn: string;
}

export interface SheetPrice {
  slug: string;
  /** Whole piastres. `null` means the branch does not offer the item. */
  price: number | null;
  exclusions: string;
  preparation: string;
}

export type RowProblem = 'unknown_item' | 'bad_price' | 'repeated' | 'too_long';

export interface ReadRow {
  /** As Excel numbers it. */
  row: number;
  slug: string;
  problem?: RowProblem;
  price?: SheetPrice;
}

const headings = [
  { title: 'الكود (ما يتغيرش)', width: 24 },
  { title: 'الاسم', width: 34 },
  { title: 'Name', width: 34 },
  { title: 'السعر بالجنيه', width: 16 },
  { title: 'مش شامل (لو فيه)', width: 30 },
  { title: 'التحضير (لو فيه)', width: 40 },
];
const maxNote = 300;
const maxPounds = 1_000_000;

/** One row for every item the place could offer, with today's prices filled in. */
export function writePriceSheet(
  items: SheetItem[],
  current: Map<string, SheetPrice>,
): Promise<Buffer> {
  const rows = items.map(({ slug, nameAr, nameEn }) => {
    const now = current.get(slug);
    return [
      { value: slug },
      { value: nameAr },
      { value: nameEn },
      now?.price ? { value: now.price / 100, type: Number } : null,
      now?.exclusions ? { value: now.exclusions } : null,
      now?.preparation ? { value: now.preparation } : null,
    ];
  });
  return writeExcelFile(
    [
      headings.map(({ title }) => ({ value: title, fontWeight: 'bold' })),
      ...rows,
    ],
    {
      columns: headings.map(({ width }) => ({ width })),
      rightToLeft: true,
      stickyRowsCount: 1,
    },
  ).toBuffer();
}

/** Reads every row, and says what is wrong with the ones it cannot use. */
export async function readPriceSheet(
  file: Buffer,
  known: Set<string>,
): Promise<ReadRow[]> {
  const rows = await readSheet(file).catch(() => {
    throw new ApiException('price_file_invalid');
  });
  const seen = new Set<string>();
  const read = rows.flatMap((cells, index): ReadRow[] => {
    const [slug, , , price, exclusions, preparation] = cells.map(cellText);
    if (index === 0 || !slug) return [];
    const row = { row: index + 1, slug };
    const pounds = readPounds(price ?? '');
    const notes = [exclusions ?? '', preparation ?? ''];
    if (!known.has(slug)) return [{ ...row, problem: 'unknown_item' }];
    if (seen.has(slug)) return [{ ...row, problem: 'repeated' }];
    seen.add(slug);
    if (pounds === undefined) return [{ ...row, problem: 'bad_price' }];
    if (notes.some((note) => note.length > maxNote)) {
      return [{ ...row, problem: 'too_long' }];
    }
    return [
      {
        ...row,
        price: {
          slug,
          price: pounds === null ? null : Math.round(pounds * 100),
          exclusions: notes[0],
          preparation: notes[1],
        },
      },
    ];
  });
  if (read.length === 0) throw new ApiException('price_file_invalid');
  return read;
}

function cellText(cell: unknown): string {
  if (typeof cell === 'string') return cell.trim();
  return typeof cell === 'number' ? String(cell) : cell ? '?' : '';
}

/** Null for an empty cell, undefined for something that is not a price. */
export function readPounds(text: string): number | null | undefined {
  const clean = text
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace('٫', '.')
    .replace(/[,٬\s]/g, '');
  if (!clean) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return undefined;
  const pounds = Number(clean);
  return pounds > 0 && pounds <= maxPounds ? pounds : undefined;
}
