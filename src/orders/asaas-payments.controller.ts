import { Body, Controller, Get, Headers, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { AsaasPaymentsService } from './asaas-payments.service';
import { PaymentCheckoutDto } from './dto/payment-checkout.dto';

@Controller('payments')
export class AsaasPaymentsController {
  constructor(private readonly payments: AsaasPaymentsService) {}

  @Get('capabilities')
  capabilities() { return this.payments.capabilities(); }

  @Post('checkout')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CUSTOMER')
  checkout(@Req() req: { user: AuthUser }, @Body() dto: PaymentCheckoutDto) {
    return this.payments.checkout(req.user.id, dto);
  }

  @Post('webhooks/asaas')
  webhook(@Headers('asaas-access-token') token: string | undefined, @Body() event: unknown) {
    return this.payments.webhook(token, event as Parameters<AsaasPaymentsService['webhook']>[1]);
  }
}
