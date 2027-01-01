/** Keeps files that only authorised staff and their owner may open. */
export abstract class PrivateFiles {
  /** Returns the key that opens the file later. */
  abstract save(content: Buffer): Promise<string>;
  abstract read(key: string): Promise<Buffer>;
  abstract remove(key: string): Promise<void>;
}
