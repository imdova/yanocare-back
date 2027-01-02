import { StreamableFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { sheetType } from '../shared/excel.js';

/** An uploaded price list, in the field `file`. */
export const PriceFile = () =>
  UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }),
  );

export const sendPriceFile = (content: Buffer) =>
  new StreamableFile(content, {
    type: sheetType,
    disposition: 'attachment; filename="yano-care-prices.xlsx"',
  });
