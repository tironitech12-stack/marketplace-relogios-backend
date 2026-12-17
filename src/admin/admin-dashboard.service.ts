import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const saleStatuses = ['PAID', 'SHIPPED', 'DELIVERED'] as const;

@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async overview() {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [activeSellers, pendingSellers, suspendedSellers, activeListings, pendingListings,
      ordersToday, ordersAwaitingPayment, deliveriesInProgress, monthSales, allSales] = await Promise.all([
      this.prisma.sellerProfile.count({ where: { status: 'APPROVED' } }),
      this.prisma.sellerProfile.count({ where: { status: 'PENDING' } }),
      this.prisma.sellerProfile.count({ where: { status: 'SUSPENDED' } }),
      this.prisma.listing.count({ where: { status: 'ACTIVE', seller: { status: 'APPROVED' } } }),
      this.prisma.listing.count({ where: { status: 'IN_REVIEW' } }),
      this.prisma.order.count({ where: { createdAt: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) } } }),
      this.prisma.order.count({ where: { status: 'PENDING_PAYMENT' } }),
      this.prisma.order.count({ where: { status: 'SHIPPED' } }),
      this.prisma.order.aggregate({ where: { status: { in: [...saleStatuses] }, paidAt: { gte: monthStart }, returnRequest: { isNot: { status: 'REFUNDED' } } }, _count: true, _sum: { totalCents: true, commissionCents: true } }),
      this.prisma.order.aggregate({ where: { status: { in: [...saleStatuses] }, returnRequest: { isNot: { status: 'REFUNDED' } } }, _count: true, _sum: { totalCents: true, commissionCents: true } }),
    ]);
    return {
      activeSellers, pendingSellers, suspendedSellers, activeListings, pendingListings,
      ordersToday, ordersAwaitingPayment, deliveriesInProgress,
      month: { orders: monthSales._count, salesCents: monthSales._sum.totalCents ?? 0, commissionCents: monthSales._sum.commissionCents ?? 0 },
      allTime: { orders: allSales._count, salesCents: allSales._sum.totalCents ?? 0, commissionCents: allSales._sum.commissionCents ?? 0 },
    };
  }
}
