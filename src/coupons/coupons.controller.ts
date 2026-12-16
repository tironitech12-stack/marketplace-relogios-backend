import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CouponsService } from './coupons.service';
import { CreateCouponDto, UpdateCouponDto, ValidateCouponDto } from './dto/coupon.dto';

@Controller('admin/coupons')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  list() { return this.coupons.list(); }

  @Post()
  create(@Body() dto: CreateCouponDto) { return this.coupons.create(dto); }

  @Patch(':id')
  setActive(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCouponDto) { return this.coupons.setActive(id, dto.active); }
}

@Controller('coupons')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CUSTOMER')
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Post('validate')
  validate(@Body() dto: ValidateCouponDto) { return this.coupons.validate(dto.code); }
}
