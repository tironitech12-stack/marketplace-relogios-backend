import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { RecordPayoutDto } from './dto/finance.dto';
import { FinanceService } from './finance.service';

@Controller('admin/finance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminFinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get() list() { return this.finance.adminList(); }
  @Get('orders/:id/reconcile') reconcile(@Param('id', ParseUUIDPipe) id: string) { return this.finance.reconcile(id); }
  @Post('orders/:id/payout') recordPayout(@Req() req: { user: AuthUser }, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RecordPayoutDto) {
    return this.finance.recordPayout(req.user.id, id, dto);
  }
}

@Controller('seller/finance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
export class SellerFinanceController {
  constructor(private readonly finance: FinanceService) {}
  @Get() list(@Req() req: { user: AuthUser }) { return this.finance.sellerList(req.user.id); }
}
