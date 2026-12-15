import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CheckoutDto } from './dto/checkout.dto';
import { OrdersService } from './orders.service';

type Req_ = { user: AuthUser };

@Controller('orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CUSTOMER')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  checkout(@Req() req: Req_, @Body() dto: CheckoutDto) {
    return this.orders.checkout(req.user.id, dto);
  }

  @Get()
  list(@Req() req: Req_) {
    return this.orders.list(req.user.id);
  }

  @Get(':id')
  get(@Req() req: Req_, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(req.user.id, id);
  }

  @Post(':id/cancel')
  cancel(@Req() req: Req_, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.cancel(req.user.id, id);
  }

  @Post(':id/confirm-delivery')
  confirmDelivery(@Req() req: Req_, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.confirmDelivery(req.user.id, id);
  }
}
