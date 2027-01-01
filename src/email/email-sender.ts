export interface Email {
  to: string;
  subject: string;
  /** Short paragraphs, in the order they are read. */
  lines: string[];
  /** A link shown as a button, or a code shown in large digits. */
  action: { label: string; url: string } | { code: string };
}

/** Sends one email. Each supplier is one implementation of this class. */
export abstract class EmailSender {
  /** False while no supplier is set, so callers can go on without email. */
  abstract readonly isOn: boolean;
  abstract send(email: Email): Promise<void>;
}
