import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UpdateContactDto } from './dto/update-contact.dto';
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

  @Put('me/contact')
  updateContact(@Req() req: { user: AuthUser }, @Body() dto: UpdateContactDto) {
    return this.sellers.updateContact(req.user.id, dto);
  }
}
