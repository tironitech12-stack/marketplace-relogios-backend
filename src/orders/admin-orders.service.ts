/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable, NotFoundException } from '@nestjs/common';
import type { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toCustomerOrder } from './orders.service';

const INCLUDE = { items: true, seller: true, buyer: true, returnRequest: true, sellerReview: true } as const;

function toAdminOrder(o: any) {
  return {
    ...toCustomerOrder(o),
    buyer: { id: o.buyer.id, name: o.buyer.name, email: o.buyer.email },
    seller: {
      id: o.sellerId,
      storeName: o.seller.storeName,
      document: o.seller.document,
    },
  };
}

@Injectable()
export class AdminOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(status?: OrderStatus) {
    const rows = await this.prisma.order.findMany({
      where: status ? { status } : {},
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toAdminOrder);
  }

  async get(id: string) {
    const o = await this.prisma.order.findFirst({
      where: { id },
      include: INCLUDE,
    });
    if (!o) throw new NotFoundException('Pedido não encontrado');
    return toAdminOrder(o);
  }
}
