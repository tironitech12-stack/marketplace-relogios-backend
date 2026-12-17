import { Module } from '@nestjs/common';
import { SellersModule } from '../sellers/sellers.module';
import { AdminOrdersController } from './admin-orders.controller';
import { AdminOrdersService } from './admin-orders.service';
import { SellerOrdersController } from './seller-orders.controller';
import { SellerOrdersService } from './seller-orders.service';
import { OrdersController } from './orders.controller';
import { OrdersExpiryJob } from './orders-expiry.job';
import { OrdersService } from './orders.service';
import { AsaasPaymentsController } from './asaas-payments.controller';
import { AsaasPaymentsService } from './asaas-payments.service';
import { AdminPostSaleController, BuyerPostSaleController, PublicSellerReviewsController, SellerPostSaleController } from './post-sale.controller';
import { PostSaleService } from './post-sale.service';

@Module({
  imports: [SellersModule],
  controllers: [
    OrdersController,
    SellerOrdersController,
    AdminOrdersController,
    AsaasPaymentsController,
    BuyerPostSaleController,
    SellerPostSaleController,
    AdminPostSaleController,
    PublicSellerReviewsController,
  ],
  providers: [
    OrdersService,
    OrdersExpiryJob,
    SellerOrdersService,
    AdminOrdersService,
    AsaasPaymentsService,
    PostSaleService,
  ],
  exports: [OrdersService],
})
export class OrdersModule {}
