import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ApprovedSellerGuard } from '../sellers/approved-seller.guard';
import { CreateShippingZoneDto, ShippingQuoteDto } from './dto/shipping-zone.dto';
import { ShippingService } from './shipping.service';

type Req_ = { user: AuthUser };

@Controller('seller/shipping-zones')
@UseGuards(JwtAuthGuard, RolesGuard, ApprovedSellerGuard)
@Roles('SELLER')
export class SellerShippingController {
  constructor(private readonly shipping: ShippingService) {}
  @Get() list(@Req() req: Req_) { return this.shipping.zones(req.user.id); }
  @Post() add(@Req() req: Req_, @Body() dto: CreateShippingZoneDto) { return this.shipping.addZone(req.user.id, dto); }
  @Delete(':id') remove(@Req() req: Req_, @Param('id', ParseUUIDPipe) id: string) { return this.shipping.removeZone(req.user.id, id); }
}

@Controller('shipping')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CUSTOMER')
export class ShippingQuoteController {
  constructor(private readonly shipping: ShippingService) {}
  @Post('quote') quote(@Req() req: Req_, @Body() dto: ShippingQuoteDto) { return this.shipping.quote(req.user.id, dto.zipCode); }
}
