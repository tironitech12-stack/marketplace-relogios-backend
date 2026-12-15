import { Module } from '@nestjs/common';
import { SellersModule } from '../sellers/sellers.module';
import { AdminListingsController } from './admin-listings.controller';
import { AdminListingsService } from './admin-listings.service';
import { PublicListingsController } from './public-listings.controller';
import { PublicListingsService } from './public-listings.service';
import { SellerListingsController } from './seller-listings.controller';
import { SellerListingsService } from './seller-listings.service';

@Module({
  imports: [SellersModule],
  controllers: [
    SellerListingsController,
    AdminListingsController,
    PublicListingsController,
  ],
  providers: [
    SellerListingsService,
    AdminListingsService,
    PublicListingsService,
  ],
})
export class ListingsModule {}
