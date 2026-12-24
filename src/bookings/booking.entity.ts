import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Court } from '../courts/court.entity.js';
import { User } from '../users/user.entity.js';
import { BookingStatus } from './booking-status.enum.js';

export const VALID_RANGE_CONSTRAINT = 'bookings_valid_range';
/** Added by hand in the migration: TypeORM cannot express EXCLUDE constraints. */
export const NO_OVERLAP_CONSTRAINT = 'bookings_no_overlap';

@Entity('bookings')
@Check(VALID_RANGE_CONSTRAINT, '"end_at" > "start_at"')
export class Booking {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'court_id', type: 'uuid' })
  courtId: string;

  @ManyToOne(() => Court, { nullable: false })
  @JoinColumn({ name: 'court_id' })
  court: Relation<Court>;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'user_id' })
  user: Relation<User>;

  @Column({ name: 'start_at', type: 'timestamptz' })
  startAt: Date;

  @Column({ name: 'end_at', type: 'timestamptz' })
  endAt: Date;

  @Column({ type: 'enum', enum: BookingStatus, default: BookingStatus.PENDING })
  status: BookingStatus;

  /** VND, always a whole number. Fixed at creation: a later price change does not reach it. */
  @Column({ name: 'total_price', type: 'int' })
  totalPrice: number;

  /** Set from phase 4 onward. Null here means "does not expire yet". */
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
