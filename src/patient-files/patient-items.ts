import type { Appointment } from '../appointments/appointment.schema.js';
import type { DoctorQuestion } from '../doctor-questions/doctor-question.schema.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { LabScanRequestDocument } from '../lab-scan-requests/lab-scan-request.schema.js';
import { shownStatus } from '../lab-scan-requests/lab-scan-request.response.js';
import type { MedicineOrder } from '../medicine-orders/medicine-order.schema.js';
import { nextStepOf, type NextStep } from '../operations/next-step.js';
import type { QuoteRequest } from '../written-quotes/quote-request.schema.js';

export const itemKinds = [
  'request',
  'appointment',
  'order',
  'quote',
  'question',
] as const;
export type ItemKind = (typeof itemKinds)[number];

export type PatientNextStep =
  | NextStep
  | 'call_clinic'
  | 'choose_pharmacy'
  | 'call_pharmacy'
  | 'send_quotes'
  | 'answer_question';

/** One thing the patient asked for, whatever it was. */
export interface PatientItem {
  kind: ItemKind;
  /** Null for a question, which has no number. */
  reference: string | null;
  status: string;
  at: Date;
  /** Who it was for. Null for a question, which names nobody. */
  patientId: string | null;
  /** Tests, scans or medicines chosen by name. */
  itemCount: number;
  fileCount: number;
  doctor: LocalizedText | null;
  slotAt: Date | null;
  service: string | null;
  /** Null when nothing is left to do. */
  nextStep: PatientNextStep | null;
}

const nothing = {
  itemCount: 0,
  fileCount: 0,
  doctor: null,
  slotAt: null,
  service: null,
};

export function fromRequest(
  request: LabScanRequestDocument,
  patientDecides: boolean,
): PatientItem {
  const status = shownStatus(request);
  return {
    ...nothing,
    kind: 'request',
    reference: request.reference,
    status,
    at: request.createdAt,
    patientId: request.patientId.toString(),
    itemCount: request.items.length,
    fileCount: request.attachmentCount,
    nextStep: nextStepOf({ status, items: request.items }, patientDecides),
  };
}

/** What the patient told the clinic stays with the clinic. */
export function fromAppointment(row: Appointment): PatientItem {
  const waiting = row.proposedSlotAt ? 'call_patient' : 'call_clinic';
  return {
    ...nothing,
    kind: 'appointment',
    reference: row.code,
    status: row.status,
    at: row.createdAt,
    patientId: row.patientId.toString(),
    doctor: { ar: row.doctorAr, en: row.doctorEn },
    slotAt: row.slotAt,
    nextStep:
      row.status === 'awaiting'
        ? waiting
        : row.status === 'confirmed'
          ? 'visit'
          : null,
  };
}

const orderSteps: Record<MedicineOrder['status'], PatientNextStep | null> = {
  submitted: 'choose_pharmacy',
  checking: 'call_pharmacy',
  priced: 'call_patient',
  accepted: 'call_pharmacy',
  preparing: 'call_pharmacy',
  on_the_way: 'call_pharmacy',
  delivered: null,
  cancelled: null,
};

export function fromOrder(row: MedicineOrder): PatientItem {
  return {
    ...nothing,
    kind: 'order',
    reference: row.reference,
    status: row.status,
    at: row.createdAt,
    patientId: row.patientId.toString(),
    itemCount: row.items.length,
    fileCount: row.files.length,
    nextStep: orderSteps[row.status],
  };
}

const quoteSteps: Record<QuoteRequest['status'], PatientNextStep | null> = {
  submitted: 'send_quotes',
  quoted: 'call_patient',
  chosen: 'call_patient',
  closed: null,
  cancelled: null,
};

export function fromQuote(row: QuoteRequest): PatientItem {
  return {
    ...nothing,
    kind: 'quote',
    reference: row.reference,
    status: row.status,
    at: row.createdAt,
    patientId: row.patientId.toString(),
    fileCount: row.files.length,
    service: row.service,
    nextStep: quoteSteps[row.status],
  };
}

/** Only that it was sent. Its words and specialty stay on the questions page. */
export function fromQuestion(row: DoctorQuestion): PatientItem {
  return {
    ...nothing,
    kind: 'question',
    reference: null,
    status: row.closedAt ? 'closed' : row.answerId ? 'answered' : 'waiting',
    at: row.createdAt,
    patientId: null,
    nextStep: row.answerId || row.closedAt ? null : 'answer_question',
  };
}
