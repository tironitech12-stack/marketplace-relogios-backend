import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SellersService } from './sellers.service';

@Controller('sellers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SELLER')
export class SellersController {
  constructor(private readonly sellers: SellersService) {}

  @Get('me')
  me(@Req() req: { user: AuthUser }) {
    return this.sellers.getMine(req.user.id);
  }
}
