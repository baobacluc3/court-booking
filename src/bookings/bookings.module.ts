import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CourtsModule } from '../courts/courts.module.js';
import { BookingExpiryProcessor } from './booking-expiry.processor.js';
import { BOOKING_EXPIRY_QUEUE } from './booking-expiry.queue.js';
import { Booking } from './booking.entity.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';
import { CourtBookingsController } from './court-bookings.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Booking]),
    BullModule.registerQueue({ name: BOOKING_EXPIRY_QUEUE }),
    CourtsModule,
  ],
  controllers: [BookingsController, CourtBookingsController],
  providers: [BookingsService, BookingExpiryProcessor],
  exports: [BookingsService],
})
export class BookingsModule {}
