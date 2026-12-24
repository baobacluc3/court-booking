import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import {
  Logger,
  type OnApplicationShutdown,
  type OnModuleDestroy,
} from '@nestjs/common';
import { type Job, Queue, type Worker } from 'bullmq';
import {
  BOOKING_EXPIRY_QUEUE,
  EXPIRE_BOOKING_JOB,
  type ExpireBookingData,
  SWEEP_INTERVAL_MS,
  SWEEP_OVERDUE_JOB,
} from './booking-expiry.queue.js';
import { BookingsService } from './bookings.service.js';

const CLOSE_TIMEOUT_MS = 3000;

/** Runs the jobs of the expiry queue. */
@Processor(BOOKING_EXPIRY_QUEUE)
export class BookingExpiryProcessor
  extends WorkerHost
  implements OnModuleDestroy, OnApplicationShutdown
{
  private readonly logger = new Logger(BookingExpiryProcessor.name);

  constructor(
    private readonly bookings: BookingsService,
    @InjectQueue(BOOKING_EXPIRY_QUEUE) private readonly queue: Queue,
  ) {
    super();
    // Without a listener BullMQ prints connection errors with console.error.
    this.queue.on('error', (error) => this.logConnectionError('Queue', error));
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case EXPIRE_BOOKING_JOB: {
        const { bookingId } = job.data as ExpireBookingData;
        await this.bookings.expire(bookingId);
        return;
      }
      case SWEEP_OVERDUE_JOB: {
        const count = await this.bookings.expireOverdue();
        if (count > 0) {
          this.logger.log(`Sweep expired ${count} overdue booking(s)`);
        }
        return;
      }
      default:
        throw new Error(`Unknown job: ${job.name}`);
    }
  }

  /**
   * Fires once Redis is reachable, so the app can start while Redis is down.
   * Upsert: restarting, or running several instances, keeps a single schedule.
   */
  @OnWorkerEvent('ready')
  async scheduleSweep(): Promise<void> {
    try {
      await this.queue.upsertJobScheduler(
        SWEEP_OVERDUE_JOB,
        { every: SWEEP_INTERVAL_MS },
        {
          name: SWEEP_OVERDUE_JOB,
          opts: { removeOnComplete: true, removeOnFail: 100 },
        },
      );
    } catch (error) {
      this.logger.error('Could not schedule the sweep', String(error));
    }
  }

  /** First shutdown phase: the running job still has its database connection. */
  async onModuleDestroy(): Promise<void> {
    await this.closeOrDisconnect(this.worker);
  }

  /** Last phase: HTTP requests are finished, so nothing adds jobs any more. */
  async onApplicationShutdown(): Promise<void> {
    await this.closeOrDisconnect(this.queue);
  }

  /**
   * close() says goodbye to Redis, and waits forever if Redis is gone.
   * After the timeout, drop the connection instead so the app can exit.
   */
  private async closeOrDisconnect(target: Worker | Queue): Promise<void> {
    const timer = setTimeout(() => {
      this.logger.warn('Redis does not answer, dropping the connection');
      target.disconnect().catch((error: Error) => this.onError(error));
    }, CLOSE_TIMEOUT_MS);
    try {
      await target.close();
    } finally {
      clearTimeout(timer);
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.error(
      `Job ${job?.name} ${job?.id} failed (attempt ${job?.attemptsMade}): ${error.message}`,
    );
  }

  @OnWorkerEvent('error')
  onError(error: Error): void {
    this.logConnectionError('Worker', error);
  }

  private logConnectionError(source: string, error: Error): void {
    // A refused connection has an empty message and only a code.
    const { code } = error as NodeJS.ErrnoException;
    this.logger.error(`${source} error: ${error.message || code}`);
  }
}
