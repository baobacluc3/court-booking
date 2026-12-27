import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Booking } from '../bookings/booking.entity.js';
import { PaymentStatus } from './payment-status.enum.js';

export const ONE_PENDING_PAYMENT_INDEX = 'payments_one_pending_per_booking';

@Entity('payments')
@Check('payments_positive_amount', '"amount" > 0')
// A rule, not an optimisation: a repeated request cannot open a second payment.
@Index(ONE_PENDING_PAYMENT_INDEX, ['bookingId'], {
  unique: true,
  where: `"status" = 'PENDING'`,
})
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'booking_id', type: 'uuid' })
  bookingId: string;

  @ManyToOne(() => Booking, (booking) => booking.payments, { nullable: false })
  @JoinColumn({ name: 'booking_id' })
  booking: Relation<Booking>;

  @Column({ type: 'varchar' })
  provider: string;

  /** The provider's id for this payment. Webhooks refer to it. */
  @Column({ name: 'provider_ref', type: 'varchar', unique: true })
  providerRef: string;

  /** VND we asked for, copied from the booking. */
  @Column({ type: 'int' })
  amount: number;

  @Column({ type: 'enum', enum: PaymentStatus, default: PaymentStatus.PENDING })
  status: PaymentStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
