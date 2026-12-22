import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { RecordPayoutDto } from './dto/finance.dto';
import { FinanceService } from './finance.service';
import { PayoutDestinationService } from './payout-destination.service';
import { ReviewPayoutDestinationDto, SavePayoutDestinationDto } from './dto/payout-destination.dto';
import { StatementReconciliationService } from './statement-reconciliation.service';

@Controller('admin/finance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminFinanceController {
  constructor(private readonly finance: FinanceService, private readonly destinations: PayoutDestinationService, private readonly statement: StatementReconciliationService) {}

  @Get() list() { return this.finance.adminList(); }
  @Get('statement') statementReport() { return this.statement.adminReport(); }
  @Get('statement/access') statementAccess() { return this.statement.accessStatus(); }
  @Get('destinations') destinationsList() { return this.destinations.adminList(); }
  @Post('destinations/:id/verify') verifyDestination(@Req() req: { user: AuthUser }, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewPayoutDestinationDto) {
    return this.destinations.decision(req.user.id, id, true, dto);
  }
  @Post('destinations/:id/reject') rejectDestination(@Req() req: { user: AuthUser }, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewPayoutDestinationDto) {
    return this.destinations.decision(req.user.id, id, false, dto);
  }
  @Get('orders/:id/reconcile') reconcile(@Param('id', ParseUUIDPipe) id: string) { return this.finance.reconcile(id); }
  @Post('orders/:id/payout') recordPayout(@Req() req: { user: AuthUser }, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RecordPayoutDto) {
    return this.finance.recordPayout(req.user.id, id, dto);
  }
}

@Controller('seller/finance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
export class SellerFinanceController {
  constructor(private readonly finance: FinanceService, private readonly destinations: PayoutDestinationService) {}
  @Get() list(@Req() req: { user: AuthUser }) { return this.finance.sellerList(req.user.id); }
  @Get('destination') destination(@Req() req: { user: AuthUser }) { return this.destinations.mine(req.user.id); }
  @Put('destination') saveDestination(@Req() req: { user: AuthUser }, @Body() dto: SavePayoutDestinationDto) {
    return this.destinations.save(req.user.id, dto);
  }
}
