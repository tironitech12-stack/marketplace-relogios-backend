import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ApprovedSellerGuard } from '../sellers/approved-seller.guard';
import { ShipOrderDto, UpdateTrackingDto } from './dto/order-ops.dto';
import { SellerOrdersService } from './seller-orders.service';

type Req_ = { user: AuthUser };

@Controller('seller/orders')
@UseGuards(JwtAuthGuard, RolesGuard, ApprovedSellerGuard)
@Roles('SELLER')
export class SellerOrdersController {
  constructor(private readonly orders: SellerOrdersService) {}

  @Get()
  list(@Req() req: Req_) {
    return this.orders.list(req.user.id);
  }

  @Get(':id')
  get(@Req() req: Req_, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(req.user.id, id);
  }

  @Post(':id/ship')
  ship(
    @Req() req: Req_,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ShipOrderDto,
  ) {
    return this.orders.ship(req.user.id, id, dto);
  }

  @Patch(':id/tracking')
  updateTracking(
    @Req() req: Req_,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTrackingDto,
  ) {
    return this.orders.updateTracking(req.user.id, id, dto);
  }
}
