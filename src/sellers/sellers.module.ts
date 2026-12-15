import { Module } from '@nestjs/common';
import { ApprovedSellerGuard } from './approved-seller.guard';
import { SellersController } from './sellers.controller';
import { SellersService } from './sellers.service';

@Module({
  controllers: [SellersController],
  providers: [SellersService, ApprovedSellerGuard],
  exports: [ApprovedSellerGuard],
})
export class SellersModule {}
