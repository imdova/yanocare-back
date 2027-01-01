import { Types } from 'mongoose';
import type { Appointment } from '../appointments/appointment.schema.js';
import type { DoctorQuestion } from '../doctor-questions/doctor-question.schema.js';
import { fromAppointment, fromQuestion } from './patient-items.js';

const at = new Date('2027-01-02T10:00:00Z');

describe('what a patient asked for', () => {
  const row = {
    code: '482175-D',
    patientId: new Types.ObjectId(),
    doctorAr: 'د. تجريبي',
    doctorEn: 'Dr. Test',
    slotAt: at,
    createdAt: at,
    status: 'awaiting',
    reason: 'صداع',
  };
  const read = (changes: object = {}) =>
    fromAppointment({ ...row, ...changes } as Appointment);

  it('never shows what the patient told the clinic', () => {
    expect(JSON.stringify(fromAppointment(appointment))).not.toContain('صداع');
  });

  it('calls whoever owes the answer about an appointment', () => {
    expect(read().nextStep).toBe('call_clinic');
    expect(read({ proposedSlotAt: at }).nextStep).toBe('call_patient');
    expect(read({ status: 'completed' }).nextStep).toBeNull();
  });

  it('keeps the words of a question out', () => {
    const question = {
      text: 'سؤال خاص',
      specialty: 'skin',
      createdAt: at,
    } as unknown as DoctorQuestion;
    const shown = JSON.stringify(fromQuestion(question));
    expect(shown).not.toContain('سؤال خاص');
    expect(shown).not.toContain('skin');
  });
});
