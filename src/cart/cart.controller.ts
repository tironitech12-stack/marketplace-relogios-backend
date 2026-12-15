import { PhotoUrlInterceptor } from '../storage/photo-url.interceptor';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CartService } from './cart.service';
import { AddCartItemDto, SetQuantityDto } from './dto/cart.dto';

type Req_ = { user: AuthUser };

@Controller('cart')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CUSTOMER')
@UseInterceptors(PhotoUrlInterceptor)
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  get(@Req() req: Req_) {
    return this.cart.get(req.user.id);
  }

  @Post('items')
  add(@Req() req: Req_, @Body() dto: AddCartItemDto) {
    return this.cart.add(req.user.id, dto.listingId, dto.quantity);
  }

  @Patch('items/:listingId')
  setQuantity(
    @Req() req: Req_,
    @Param('listingId', ParseUUIDPipe) listingId: string,
    @Body() dto: SetQuantityDto,
  ) {
    return this.cart.setQuantity(req.user.id, listingId, dto.quantity);
  }

  @Delete('items/:listingId')
  remove(
    @Req() req: Req_,
    @Param('listingId', ParseUUIDPipe) listingId: string,
  ) {
    return this.cart.remove(req.user.id, listingId);
  }

  @Delete()
  clear(@Req() req: Req_) {
    return this.cart.clear(req.user.id);
  }
}
