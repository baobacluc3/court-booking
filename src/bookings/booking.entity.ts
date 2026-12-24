import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Exclusion,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Court } from '../courts/court.entity.js';
import { User } from '../users/user.entity.js';
import { BookingStatus } from './booking-status.enum.js';

@Entity('bookings')
@Check('bookings_valid_range', '"end_at" > "start_at"')
// The migration creates this one. It is repeated here because TypeORM drops
// constraints it does not know when it generates the next migration.
@Exclusion(
  'bookings_no_overlap',
  `USING gist ("court_id" WITH =, tstzrange("start_at", "end_at") WITH &&) WHERE ("status" IN ('PENDING', 'CONFIRMED'))`,
)
export class Booking {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'court_id', type: 'uuid' })
  courtId: string;

  @ManyToOne(() => Court, { nullable: false })
  @JoinColumn({ name: 'court_id' })
  court: Relation<Court>;

  /** Who booked. */
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'user_id' })
  user: Relation<User>;

  @Column({ name: 'start_at', type: 'timestamptz' })
  startAt: Date;

  /** Not part of the booking: another one may start at this moment. */
  @Column({ name: 'end_at', type: 'timestamptz' })
  endAt: Date;

  @Column({ type: 'enum', enum: BookingStatus, default: BookingStatus.PENDING })
  status: BookingStatus;

  /** VND, fixed when booking. Later price changes of the court do not matter. */
  @Column({ name: 'total_price', type: 'int' })
  totalPrice: number;

  /** When an unpaid booking gives its slot back. Not used until phase 4. */
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
