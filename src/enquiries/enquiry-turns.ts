import type { QueryFilter } from 'mongoose';
import type { EnquiryTurn } from './enquiries.schemas.js';
import type { Enquiry } from './enquiry.schema.js';

/** Nobody called yet, or the day to call again has come. */
export const waitsForCall = (today: string): QueryFilter<Enquiry> => ({
  answeredAt: null,
  $or: [{ callOn: null }, { callOn: { $lte: today } }],
});

/** Each message is in one turn only. */
export function inTurn(turn: EnquiryTurn, today: string): QueryFilter<Enquiry> {
  switch (turn) {
    case 'contact':
    case 'partner':
      return { kind: turn, ...waitsForCall(today) };
    case 'later':
      return { answeredAt: null, callOn: { $gt: today } };
    case 'done':
      return { answeredAt: { $ne: null } };
  }
}
