import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { Env } from '../config/env.schema.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { isDuplicateKey } from '../infrastructure/database/is-duplicate-key.js';
import { SmsSender } from '../sms/sms-sender.js';
import { SignInCode } from './sign-in-code.schema.js';

const minute = 60_000;
export const signInCodeRules = {
  lifetime: 5 * minute,
  resendAfter: minute,
  maxAttempts: 5,
  window: 60 * minute,
  maxSentInWindow: 5,
};

@Injectable()
export class SignInCodeService {
  constructor(
    @InjectModel(SignInCode.name) private readonly codes: Model<SignInCode>,
    private readonly sms: SmsSender,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Replaces any earlier code for this number and texts the new one. */
  async send(mobile: string): Promise<void> {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.reserve(mobile, this.hash(mobile, code));
    try {
      await this.sms.send(mobile, `كود يانو كير: ${code}`);
    } catch (error) {
      // Nothing arrived, so the patient may ask again at once.
      await this.codes.updateOne({ mobile }, { $set: { sentAt: new Date(0) } });
      throw error;
    }
  }

  /** Each code works once. Every try counts, even when several arrive together. */
  async consume(mobile: string, code: string): Promise<void> {
    const stored = await this.codes
      .findOneAndUpdate(
        {
          mobile,
          codeExpiresAt: { $gt: new Date() },
          attempts: { $lt: signInCodeRules.maxAttempts },
        },
        { $inc: { attempts: 1 } },
      )
      .lean()
      .exec();
    if (!stored) throw new ApiException('code_expired');
    if (!sameHash(stored.codeHash, this.hash(mobile, code))) {
      throw new ApiException('code_invalid');
    }

    const used = await this.codes.updateOne(
      {
        mobile,
        codeHash: stored.codeHash,
        codeExpiresAt: { $gt: new Date(0) },
      },
      { $set: { codeExpiresAt: new Date(0) } },
    );
    if (used.modifiedCount === 0) throw new ApiException('code_expired');
  }

  /** One atomic write checks the limits and stores the code. */
  private async reserve(mobile: string, codeHash: string): Promise<void> {
    const now = new Date();
    const ago = (time: number) => new Date(now.getTime() - time);
    const { lifetime, resendAfter, window, maxSentInWindow } = signInCodeRules;
    const windowIsOver = { $lte: ['$windowStartedAt', ago(window)] };
    try {
      await this.codes.updateOne(
        {
          mobile,
          sentAt: { $lte: ago(resendAfter) },
          $or: [
            { sentInWindow: { $lt: maxSentInWindow } },
            { windowStartedAt: { $lte: ago(window) } },
          ],
        },
        [
          {
            $set: {
              codeHash,
              attempts: 0,
              sentAt: now,
              codeExpiresAt: new Date(now.getTime() + lifetime),
              sentInWindow: {
                $cond: [
                  windowIsOver,
                  1,
                  { $add: [{ $ifNull: ['$sentInWindow', 0] }, 1] },
                ],
              },
              windowStartedAt: {
                $cond: [windowIsOver, now, '$windowStartedAt'],
              },
            },
          },
        ],
        { upsert: true, updatePipeline: true },
      );
    } catch (error) {
      // A row exists but did not match, so a limit applies.
      if (isDuplicateKey(error)) throw new ApiException('code_sent_recently');
      throw error;
    }
  }

  private hash(mobile: string, code: string): string {
    return createHmac('sha256', this.config.get('AUTH_SECRET', { infer: true }))
      .update(`${mobile}:${code}`)
      .digest('hex');
  }
}

function sameHash(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
