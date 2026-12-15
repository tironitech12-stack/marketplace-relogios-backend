import { Module } from '@nestjs/common';
import { SellersModule } from '../sellers/sellers.module';
import { SellerListingsController } from './seller-listings.controller';
import { SellerListingsService } from './seller-listings.service';

@Module({
  imports: [SellersModule],
  controllers: [SellerListingsController],
  providers: [SellerListingsService],
})
export class ListingsModule {}
