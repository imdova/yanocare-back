import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { StaffAccountsService } from './staff-accounts.service.js';
import { User, type UserDocument } from './user.schema.js';

export interface NewPerson {
  name: string;
  email: string;
  mobile: string;
  branchId: Types.ObjectId;
  workScreen: string;
}

/**
 * The people of one place, as its manager may see and change them. Other
 * managers are shown and never changed, and other places are never reached.
 */
@Injectable()
export class PlacePeopleService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly accounts: StaffAccountsService,
  ) {}

  list({ branchIds }: UserDocument): Promise<UserDocument[]> {
    return this.users
      .find({
        roles: 'provider',
        active: true,
        branchIds: { $in: branchIds },
      })
      .select('+passwordHash')
      .sort({ createdAt: 1 })
      .exec();
  }

  /** Returns the secret for their link. Never takes over another account. */
  async add({ branchId, ...person }: NewPerson): Promise<string> {
    const before = await this.users.findOne({ email: person.email });
    const isFree =
      !before || (!before.active && before.roles.includes('provider'));
    if (!isFree) throw new ApiException('email_taken');
    return this.accounts.save({
      ...person,
      role: 'provider',
      branchIds: [branchId],
    });
  }

  async require(manager: UserDocument, email: string): Promise<UserDocument> {
    const person = (await this.list(manager)).find(
      (other) => other.email === email,
    );
    const isOwn =
      person &&
      !person.roles.includes('place_manager') &&
      person.branchIds.every((id) =>
        manager.branchIds.some((own) => own.equals(id)),
      );
    if (!isOwn) throw new ApiException('person_not_found');
    return person;
  }
}
