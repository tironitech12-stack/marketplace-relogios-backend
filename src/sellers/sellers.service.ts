import { Injectable, NotFoundException } from '@nestjs/common';
import type { SellerStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type MySellerProfile = {
  storeName: string;
  document: string;
  description: string;
  status: SellerStatus;
  rejectionReason: string | null;
};

@Injectable()
export class SellersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMine(userId: string): Promise<MySellerProfile> {
    const p = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!p) throw new NotFoundException('Você ainda não tem uma loja');
    return {
      storeName: p.storeName,
      document: p.document,
      description: p.description,
      status: p.status,
      rejectionReason: p.rejectionReason,
    };
  }
}
