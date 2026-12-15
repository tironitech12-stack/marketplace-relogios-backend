import { Module } from '@nestjs/common';
import { SellersModule } from '../sellers/sellers.module';
import { AdminOrdersController } from './admin-orders.controller';
import { AdminOrdersService } from './admin-orders.service';
import { SellerOrdersController } from './seller-orders.controller';
import { SellerOrdersService } from './seller-orders.service';
import { OrdersController } from './orders.controller';
import { OrdersExpiryJob } from './orders-expiry.job';
import { OrdersService } from './orders.service';

@Module({
  imports: [SellersModule],
  controllers: [
    OrdersController,
    SellerOrdersController,
    AdminOrdersController,
  ],
  providers: [
    OrdersService,
    OrdersExpiryJob,
    SellerOrdersService,
    AdminOrdersService,
  ],
  exports: [OrdersService],
})
export class OrdersModule {}
