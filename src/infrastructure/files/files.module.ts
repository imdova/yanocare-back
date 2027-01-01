import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.schema.js';
import { EncryptedDiskFiles } from './encrypted-disk-files.js';
import { PrivateFiles } from './private-files.js';

@Module({
  providers: [
    {
      provide: PrivateFiles,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new EncryptedDiskFiles(
          config.get('FILES_DIR', { infer: true }),
          Buffer.from(
            config.get('FILES_ENCRYPTION_KEY', { infer: true }),
            'base64',
          ),
        ),
    },
  ],
  exports: [PrivateFiles],
})
export class FilesModule {}
