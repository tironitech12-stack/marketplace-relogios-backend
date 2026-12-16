import { Module } from '@nestjs/common';
import { AdminSellersController } from './admin-sellers.controller';
import { AdminSellersService } from './admin-sellers.service';
import { AdminDashboardController } from './admin-dashboard.controller';
import { AdminDashboardService } from './admin-dashboard.service';

@Module({
  controllers: [AdminSellersController, AdminDashboardController],
  providers: [AdminSellersService, AdminDashboardService],
})
export class AdminModule {}
