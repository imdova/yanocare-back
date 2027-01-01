/** Sends a text message. Each supplier is one implementation of this class. */
export abstract class SmsSender {
  abstract send(mobile: string, text: string): Promise<void>;
}
