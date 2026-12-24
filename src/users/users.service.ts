import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { User } from './user.entity.js';

const PG_UNIQUE_VIOLATION = '23505';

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
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === PG_UNIQUE_VIOLATION
      ) {
        throw new ConflictException({
          code: 'EMAIL_TAKEN',
          message: 'Email is already registered',
        });
      }
      throw error;
    }
  }
}
