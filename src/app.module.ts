import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { CartModule } from './cart/cart.module';
import { ListingsModule } from './listings/listings.module';
import { SellersModule } from './sellers/sellers.module';
import { OrdersModule } from './orders/orders.module';
import { StorageModule } from './storage/storage.module';
import { PrismaModule } from './prisma/prisma.module';
import { HealthController } from './health/health.controller';
import { CouponsModule } from './coupons/coupons.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      // Nos testes (NODE_ENV=test, definido pelo Jest) o .env local não pode interferir.
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    PrismaModule,
    StorageModule,
    AuthModule,
    SellersModule,
    AdminModule,
    ListingsModule,
    CartModule,
    OrdersModule,
    CouponsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
