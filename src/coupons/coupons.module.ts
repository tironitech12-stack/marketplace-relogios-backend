import { Module } from '@nestjs/common';
import { AdminCouponsController, CouponsController } from './coupons.controller';
import { CouponsService } from './coupons.service';

@Module({ controllers: [AdminCouponsController, CouponsController], providers: [CouponsService] })
export class CouponsModule {}
