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
import { User } from '../users/user.entity.js';
import { Sport } from './sport.enum.js';

export const OPENING_HOURS_CONSTRAINT = 'courts_valid_opening_hours';

@Entity('courts')
@Check('courts_positive_price', '"price_per_hour" > 0')
@Check(OPENING_HOURS_CONSTRAINT, '"close_time" > "open_time"')
export class Court {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'owner_id', type: 'uuid' })
  ownerId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'owner_id' })
  owner: Relation<User>;

  @Column({ type: 'varchar' })
  name: string;

  @Column({ type: 'enum', enum: Sport })
  sport: Sport;

  @Column({ type: 'varchar' })
  district: string;

  @Column({ type: 'varchar' })
  address: string;

  /** VND, always a whole number. */
  @Column({ name: 'price_per_hour', type: 'int' })
  pricePerHour: number;

  /** Local time in Asia/Ho_Chi_Minh. PostgreSQL returns it as HH:MM:SS. */
  @Column({ name: 'open_time', type: 'time' })
  openTime: string;

  /** Same as openTime. 24:00 means midnight at the end of the day. */
  @Column({ name: 'close_time', type: 'time' })
  closeTime: string;

  /** False hides the court from the public. Courts are never deleted. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
