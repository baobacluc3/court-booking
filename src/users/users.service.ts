import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { isPgError, PgErrorCode } from '../common/database/pg-error.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import type { Role } from './role.enum.js';
import { User } from './user.entity.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.users.findOneBy({ email });
  }

  async create(
    data: Pick<User, 'email' | 'passwordHash' | 'fullName'>,
  ): Promise<User> {
    try {
      return await this.users.save(this.users.create(data));
    } catch (error) {
      // The unique constraint decides, so two sign-ups at once cannot both win.
      if (isPgError(error, PgErrorCode.UNIQUE_VIOLATION)) {
        throw new ConflictException({
          code: 'EMAIL_TAKEN',
          message: 'Email is already registered',
        });
      }
      throw error;
    }
  }

  async changeRole(admin: AuthUser, id: string, role: Role): Promise<User> {
    // Otherwise the last admin could lock everyone out.
    if (admin.id === id) {
      throw new ForbiddenException({
        code: 'CANNOT_CHANGE_OWN_ROLE',
        message: 'You cannot change your own role',
      });
    }

    await this.users.update({ id }, { role });
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User not found',
      });
    }
    return user;
  }
}
