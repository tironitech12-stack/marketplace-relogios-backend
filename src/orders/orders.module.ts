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
import { AdminFinanceController, SellerFinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { PayoutDestinationService } from './payout-destination.service';
import { StatementReconciliationService } from './statement-reconciliation.service';
import { OrderEmailService } from './order-email.service';
import { ShippingService } from './shipping.service';
import { SellerShippingController, ShippingQuoteController } from './shipping.controller';
import { DeliveryIssuesService } from './delivery-issues.service';
import { BuyerDeliveryIssuesController, SellerDeliveryIssuesController, AdminDeliveryIssuesController } from './delivery-issues.controller';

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
    AdminFinanceController,
    SellerFinanceController,
    SellerShippingController,
    ShippingQuoteController,
    BuyerDeliveryIssuesController,
    SellerDeliveryIssuesController,
    AdminDeliveryIssuesController,
  ],
  providers: [
    OrdersService,
    OrdersExpiryJob,
    SellerOrdersService,
    AdminOrdersService,
    AsaasPaymentsService,
    PostSaleService,
    FinanceService,
    PayoutDestinationService,
    StatementReconciliationService,
    OrderEmailService,
    ShippingService,
    DeliveryIssuesService,
  ],
  exports: [OrdersService],
})
export class OrdersModule {}
