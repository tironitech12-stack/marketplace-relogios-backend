import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { PostSaleService } from './post-sale.service';
import { AdminDecisionDto, RefundRecordedDto, RequestReturnDto, ReviewSellerDto } from './dto/post-sale.dto';

type Request = { user: AuthUser };

@Controller('buyer')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CUSTOMER')
export class BuyerPostSaleController {
  constructor(private readonly service: PostSaleService) {}

  @Get('returns') returns(@Req() req: Request) { return this.service.buyerReturns(req.user.id); }
  @Get('reviews') reviews(@Req() req: Request) { return this.service.buyerReviews(req.user.id); }
  @Post('orders/:id/return') requestReturn(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RequestReturnDto) { return this.service.requestReturn(req.user.id, id, dto); }
  @Post('orders/:id/review') review(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewSellerDto) { return this.service.reviewSeller(req.user.id, id, dto); }
}

@Controller('seller')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
export class SellerPostSaleController {
  constructor(private readonly service: PostSaleService) {}
  @Get('returns') returns(@Req() req: Request) { return this.service.sellerReturns(req.user.id); }
  @Get('reviews') reviews(@Req() req: Request) { return this.service.sellerReviews(req.user.id); }
}

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminPostSaleController {
  constructor(private readonly service: PostSaleService) {}
  @Get('returns') returns() { return this.service.adminReturns(); }
  @Post('returns/:id/approve') approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminDecisionDto) { return this.service.decideReturn(id, true, dto.note); }
  @Post('returns/:id/reject') reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminDecisionDto) { return this.service.decideReturn(id, false, dto.note); }
  @Post('returns/:id/received') received(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminDecisionDto) { return this.service.confirmReturnReceipt(id, dto.note); }
  @Post('returns/:id/refund-recorded') refunded(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RefundRecordedDto) { return this.service.recordRefund(id, dto.refundReference); }
  @Get('reviews') reviews() { return this.service.adminReviews(); }
  @Post('reviews/:id/publish') publish(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminDecisionDto) { return this.service.moderateReview(id, true, dto.note); }
  @Post('reviews/:id/reject') rejectReview(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminDecisionDto) { return this.service.moderateReview(id, false, dto.note); }
}

@Controller('sellers')
export class PublicSellerReviewsController {
  constructor(private readonly service: PostSaleService) {}
  @Get(':id/reviews') reviews(@Param('id', ParseUUIDPipe) id: string) { return this.service.publicReviews(id); }
}
