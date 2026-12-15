import { PhotoUrlInterceptor } from '../storage/photo-url.interceptor';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AdminListingsService } from './admin-listings.service';
import { ListAdminListingsQueryDto, ReasonDto } from './dto/admin-listing.dto';

@Controller('admin/listings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@UseInterceptors(PhotoUrlInterceptor)
export class AdminListingsController {
  constructor(private readonly listings: AdminListingsService) {}

  @Get()
  list(@Query() query: ListAdminListingsQueryDto) {
    return this.listings.list(query.status);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.listings.get(id);
  }

  @Post(':id/approve')
  approve(
    @Req() req: { user: AuthUser },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.listings.approve(req.user.id, id);
  }

  @Post(':id/reject')
  reject(
    @Req() req: { user: AuthUser },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.listings.reject(req.user.id, id, dto.reason);
  }

  @Post(':id/suspend')
  suspend(
    @Req() req: { user: AuthUser },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.listings.suspend(req.user.id, id, dto.reason);
  }

  @Post(':id/reinstate')
  reinstate(
    @Req() req: { user: AuthUser },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.listings.reinstate(req.user.id, id);
  }
}
