import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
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

  @Get('sessions/:id/pix')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CUSTOMER')
  pix(@Req() req: { user: AuthUser }, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.pixCode(req.user.id, id);
  }

  @Get('sessions/:id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CUSTOMER')
  status(@Req() req: { user: AuthUser }, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.sessionStatus(req.user.id, id);
  }

  @Delete('sessions/:id/pix')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CUSTOMER')
  cancelPix(@Req() req: { user: AuthUser }, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.cancelPix(req.user.id, id);
  }

  @Post('webhooks/asaas')
  @HttpCode(200)
  webhook(@Headers('asaas-access-token') token: string | undefined, @Body() event: unknown) {
    return this.payments.webhook(token, event as Parameters<AsaasPaymentsService['webhook']>[1]);
  }
}
