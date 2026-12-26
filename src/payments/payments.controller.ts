import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { PaymentResponseDto } from './dto/payment-response.dto.js';
import {
  PaymentWebhookDto,
  WebhookResultDto,
} from './dto/payment-webhook.dto.js';
import { PaymentsService } from './payments.service.js';
import { WebhookSignatureGuard } from './webhook-signature.guard.js';
import { SIGNATURE_HEADER, TIMESTAMP_HEADER } from './webhook-signature.js';

@ApiTags('payments')
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('bookings/:id/payments')
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: PaymentResponseDto })
  async create(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PaymentResponseDto> {
    return PaymentResponseDto.from(await this.payments.create(user, id));
  }

  /** Called by the payment gateway, not by users. */
  @Post('payments/webhook')
  @Public()
  @UseGuards(WebhookSignatureGuard)
  @HttpCode(200)
  @ApiHeader({ name: TIMESTAMP_HEADER, description: 'Unix seconds' })
  @ApiHeader({ name: SIGNATURE_HEADER, description: 'HMAC-SHA256, hex' })
  @ApiOkResponse({ type: WebhookResultDto })
  webhook(@Body() event: PaymentWebhookDto): Promise<WebhookResultDto> {
    return this.payments.handleWebhook(event);
  }
}
