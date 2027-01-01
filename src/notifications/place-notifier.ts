import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Types } from 'mongoose';
import { UsersService } from '../auth/users.service.js';
import type { Env } from '../config/env.schema.js';
import { SmsSender } from '../sms/sms-sender.js';

/** Tells the staff of a branch that a visit waits for their answer. */
@Injectable()
export class PlaceNotifier {
  private readonly logger = new Logger(PlaceNotifier.name);

  constructor(
    private readonly sms: SmsSender,
    private readonly users: UsersService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Says nothing about the patient or the items. */
  async newRequest(
    branchId: Types.ObjectId,
    screen: '/lab' | '/clinic' | '/pharmacy' = '/lab',
  ): Promise<void> {
    const link = new URL(screen, this.config.get('SITE_URL', { infer: true }));
    try {
      const mobiles = await this.users.mobilesOfBranch(branchId);
      await Promise.all(
        mobiles.map((mobile) =>
          this.sms.send(mobile, `يانو كير: عندكم طلب مستني ردكم. ${link.href}`),
        ),
      );
    } catch {
      this.logger.warn(`Branch ${branchId.toString()} was not told`);
    }
  }
}
