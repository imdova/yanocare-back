import { Injectable, Logger } from '@nestjs/common';

type Listener = (reference: string) => Promise<void>;

/** Tells whoever makes offers that a request needs prices, without knowing them. */
@Injectable()
export class RequestsToPrice {
  private readonly logger = new Logger(RequestsToPrice.name);
  private readonly listeners: Listener[] = [];

  listen(listener: Listener): void {
    this.listeners.push(listener);
  }

  /** The request is already saved, so a failing listener must not lose it. */
  async announce(reference: string): Promise<void> {
    for (const listener of this.listeners) {
      await listener(reference).catch((error: unknown) =>
        this.logger.error(`After ${reference}: ${String(error)}`),
      );
    }
  }
}
