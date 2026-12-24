import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { isPgError, PgErrorCode } from '../common/database/pg-error.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import { Role } from '../users/role.enum.js';
import { Court, OPENING_HOURS_CONSTRAINT } from './court.entity.js';
import type { CreateCourtDto } from './dto/create-court.dto.js';
import type { ListCourtsDto } from './dto/list-courts.dto.js';
import type { UpdateCourtDto } from './dto/update-court.dto.js';

@Injectable()
export class CourtsService {
  constructor(
    @InjectRepository(Court) private readonly courts: Repository<Court>,
  ) {}

  /** One page of the courts the public can see, and how many there are. */
  findPage(query: ListCourtsDto): Promise<[Court[], number]> {
    return this.courts.findAndCount({
      where: {
        isActive: true,
        pricePerHour: Between(query.minPrice, query.maxPrice),
        ...(query.sport && { sport: query.sport }),
        ...(query.district && { district: query.district }),
      },
      // id breaks ties: without it a court could appear on two pages.
      order: { [query.sort]: query.order, id: 'asc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
  }

  async findActive(id: string): Promise<Court> {
    return this.orNotFound(await this.courts.findOneBy({ id, isActive: true }));
  }

  async create(user: AuthUser, dto: CreateCourtDto): Promise<Court> {
    const court = this.courts.create(dto);
    court.ownerId = user.id;
    return this.checkOpeningHours(() => this.courts.save(court));
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateCourtDto,
  ): Promise<Court> {
    await this.findManaged(user, id);
    // Writes only the fields sent, so it cannot undo a change made meanwhile.
    await this.checkOpeningHours(() => this.courts.update({ id }, dto));
    return this.orNotFound(await this.courts.findOneBy({ id }));
  }

  /** Hides the court. Its data and bookings stay. */
  async hide(user: AuthUser, id: string): Promise<void> {
    await this.findManaged(user, id);
    await this.courts.update({ id }, { isActive: false });
  }

  /** Finds a court, hidden or not, that this user is allowed to manage. */
  private async findManaged(user: AuthUser, id: string): Promise<Court> {
    const court = this.orNotFound(await this.courts.findOneBy({ id }));
    if (user.role !== Role.ADMIN && court.ownerId !== user.id) {
      throw new ForbiddenException({
        code: 'NOT_COURT_OWNER',
        message: 'You can only manage your own courts',
      });
    }
    return court;
  }

  private orNotFound(court: Court | null): Court {
    if (!court) {
      throw new NotFoundException({
        code: 'COURT_NOT_FOUND',
        message: 'Court not found',
      });
    }
    return court;
  }

  /**
   * The check constraint compares the two times. A PATCH may send only one of
   * them, and the database always knows the current value of the other.
   */
  private async checkOpeningHours<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (
        isPgError(error, PgErrorCode.CHECK_VIOLATION, OPENING_HOURS_CONSTRAINT)
      ) {
        throw new BadRequestException({
          code: 'INVALID_OPENING_HOURS',
          message: 'closeTime must be after openTime',
        });
      }
      throw error;
    }
  }
}
