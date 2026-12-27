import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { FakeGatewayParams, FinishPaymentDto } from './dto/fake-gateway.dto.js';
import { PaymentResponseDto } from './dto/payment-response.dto.js';
import { FakeGatewayService } from './fake-gateway.service.js';

/**
 * Behind the page where the customer pays with fake money. Public, because a
 * gateway does not know our users: whoever has the random providerRef may pay.
 */
@ApiTags('fake gateway')
@Public()
@Controller('fake-gateway/:providerRef')
export class FakeGatewayController {
  constructor(private readonly gateway: FakeGatewayService) {}

  @Get()
  @ApiOkResponse({ type: PaymentResponseDto })
  async find(
    @Param() { providerRef }: FakeGatewayParams,
  ): Promise<PaymentResponseDto> {
    return PaymentResponseDto.from(await this.gateway.find(providerRef));
  }

  @Post()
  @HttpCode(200)
  @ApiOkResponse({ type: PaymentResponseDto })
  async finish(
    @Param() { providerRef }: FakeGatewayParams,
    @Body() { type }: FinishPaymentDto,
    @Req() { socket }: Request,
  ): Promise<PaymentResponseDto> {
    // The webhook goes to this same app: the port on which this request came in.
    const appUrl = `http://127.0.0.1:${socket.localPort}`;
    return PaymentResponseDto.from(
      await this.gateway.finish(providerRef, type, appUrl),
    );
  }
}
