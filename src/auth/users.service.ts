import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { User } from './user.schema.js';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly users: Model<User>) {}

  async mobileOf(userId: Types.ObjectId): Promise<string> {
    return (await this.users.findById(userId).orFail()).mobile;
  }
}
