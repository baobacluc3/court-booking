import { CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/** One row per webhook event already handled. The primary key rejects repeats. */
@Entity('webhook_events')
export class WebhookEvent {
  @PrimaryColumn({ type: 'varchar' })
  provider: string;

  @PrimaryColumn({ name: 'event_id', type: 'varchar' })
  eventId: string;

  @CreateDateColumn({ name: 'received_at', type: 'timestamptz' })
  receivedAt: Date;
}
