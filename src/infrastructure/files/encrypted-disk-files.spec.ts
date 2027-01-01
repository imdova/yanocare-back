import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EncryptedDiskFiles } from './encrypted-disk-files.js';

describe('EncryptedDiskFiles', () => {
  const content = Buffer.from('a prescription');
  let directory: string;
  let files: EncryptedDiskFiles;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'files-'));
    files = new EncryptedDiskFiles(directory, randomBytes(32));
  });
  afterEach(() => rm(directory, { recursive: true }));

  it('returns what was saved, and never stores it readable', async () => {
    const key = await files.save(content);
    expect(await files.read(key)).toEqual(content);
    expect((await readFile(join(directory, key))).includes(content)).toBe(
      false,
    );
  });

  it('refuses a file that was changed on disk', async () => {
    const key = await files.save(content);
    const stored = await readFile(join(directory, key));
    stored[stored.length - 1] ^= 1;
    await writeFile(join(directory, key), stored);
    await expect(files.read(key)).rejects.toThrow();
  });

  it('refuses keys that could leave the folder', async () => {
    await expect(files.read('../../etc/passwd')).rejects.toThrow(
      'Invalid file key',
    );
  });
});
