import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { DeliveryIssueMessageDto } from './dto/delivery-issue.dto';
import { DeliveryIssuesService } from './delivery-issues.service';

type Request = { user: AuthUser };

@Controller('buyer/delivery-issues')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CUSTOMER')
export class BuyerDeliveryIssuesController {
  constructor(private readonly service: DeliveryIssuesService) {}
  @Get() list(@Req() req: Request) { return this.service.list(req.user.id, 'CUSTOMER'); }
  @Post('orders/:orderId') open(@Req() req: Request, @Param('orderId', ParseUUIDPipe) orderId: string, @Body() dto: DeliveryIssueMessageDto) { return this.service.open(req.user.id, orderId, dto.body); }
  @Post(':id/messages') reply(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeliveryIssueMessageDto) { return this.service.reply(id, req.user.id, 'CUSTOMER', dto.body); }
}

@Controller('seller/delivery-issues')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
export class SellerDeliveryIssuesController {
  constructor(private readonly service: DeliveryIssuesService) {}
  @Get() list(@Req() req: Request) { return this.service.list(req.user.id, 'SELLER'); }
  @Post(':id/messages') reply(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeliveryIssueMessageDto) { return this.service.reply(id, req.user.id, 'SELLER', dto.body); }
}

@Controller('admin/delivery-issues')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminDeliveryIssuesController {
  constructor(private readonly service: DeliveryIssuesService) {}
  @Get() list(@Req() req: Request) { return this.service.list(req.user.id, 'ADMIN'); }
  @Post(':id/messages') reply(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeliveryIssueMessageDto) { return this.service.reply(id, req.user.id, 'ADMIN', dto.body); }
  @Post(':id/resolve') resolve(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeliveryIssueMessageDto) { return this.service.resolve(id, req.user.id, dto.body); }
}
