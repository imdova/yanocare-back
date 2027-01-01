import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PrivateFiles } from './private-files.js';

const algorithm = 'aes-256-gcm';
const ivLength = 12;
const tagLength = 16;

/** Encrypted files on the server's own disk. Layout: iv, then tag, then content. */
export class EncryptedDiskFiles extends PrivateFiles {
  constructor(
    private readonly directory: string,
    private readonly encryptionKey: Buffer,
  ) {
    super();
  }

  async save(content: Buffer): Promise<string> {
    const key = randomUUID();
    const iv = randomBytes(ivLength);
    const cipher = createCipheriv(algorithm, this.encryptionKey, iv);
    const body = Buffer.concat([cipher.update(content), cipher.final()]);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await writeFile(
      this.pathOf(key),
      Buffer.concat([iv, cipher.getAuthTag(), body]),
      { mode: 0o600 },
    );
    return key;
  }

  async read(key: string): Promise<Buffer> {
    const stored = await readFile(this.pathOf(key));
    const decipher = createDecipheriv(
      algorithm,
      this.encryptionKey,
      stored.subarray(0, ivLength),
    );
    decipher.setAuthTag(stored.subarray(ivLength, ivLength + tagLength));
    return Buffer.concat([
      decipher.update(stored.subarray(ivLength + tagLength)),
      decipher.final(),
    ]);
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }

  private pathOf(key: string): string {
    if (!/^[0-9a-f-]{36}$/.test(key)) throw new Error('Invalid file key');
    return join(this.directory, key);
  }
}
