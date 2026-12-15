import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AdminSellersService } from './admin-sellers.service';
import { ListSellersQueryDto } from './dto/list-sellers-query.dto';
import { RejectSellerDto } from './dto/reject-seller.dto';

@Controller('admin/sellers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminSellersController {
  constructor(private readonly sellers: AdminSellersService) {}

  @Get()
  list(@Query() query: ListSellersQueryDto) {
    return this.sellers.list(query.status);
  }

  @Post(':id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellers.approve(id);
  }

  @Post(':id/reject')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectSellerDto) {
    return this.sellers.reject(id, dto.reason);
  }
}
