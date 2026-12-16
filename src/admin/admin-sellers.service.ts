import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { SellerStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminSellersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(status: SellerStatus = 'PENDING') {
    const profiles = await this.prisma.sellerProfile.findMany({
      where: { status },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    });
    return profiles.map((p) => ({
      id: p.id,
      storeName: p.storeName,
      document: p.document,
      description: p.description,
      status: p.status,
      rejectionReason: p.rejectionReason,
      createdAt: p.createdAt,
      phone: p.phone,
      zipCode: p.zipCode,
      street: p.street,
      streetNumber: p.streetNumber,
      complement: p.complement,
      district: p.district,
      city: p.city,
      state: p.state,
      user: { id: p.user.id, name: p.user.name, email: p.user.email },
    }));
  }

  async listAll() {
    const statuses: SellerStatus[] = ['PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED'];
    const groups = await Promise.all(statuses.map((status) => this.list(status)));
    return groups.flat().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async suspend(id: string, reason: string) {
    const motivo = reason?.trim();
    if (!motivo) throw new BadRequestException('Informe o motivo da suspensão');
    const profile = await this.find(id);
    if (profile.status !== 'APPROVED')
      throw new ConflictException('Somente vendedores ativos podem ser suspensos');
    return this.summary(await this.prisma.sellerProfile.update({
      where: { id },
      data: { status: 'SUSPENDED', rejectionReason: motivo, reviewedAt: new Date() },
    }));
  }

  async reinstate(id: string) {
    const profile = await this.find(id);
    if (profile.status !== 'SUSPENDED')
      throw new ConflictException('Somente vendedores suspensos podem ser reativados');
    return this.summary(await this.prisma.sellerProfile.update({
      where: { id },
      data: { status: 'APPROVED', rejectionReason: null, reviewedAt: new Date() },
    }));
  }

  async approve(id: string) {
    const profile = await this.find(id);
    if (profile.status === 'APPROVED')
      throw new ConflictException('Este vendedor já está aprovado');
    return this.summary(
      await this.prisma.sellerProfile.update({
        where: { id },
        data: {
          status: 'APPROVED',
          rejectionReason: null,
          reviewedAt: new Date(),
        },
      }),
    );
  }

  async reject(id: string, reason: string) {
    const motivo = reason?.trim();
    if (!motivo) throw new BadRequestException('Informe o motivo da rejeição');
    const profile = await this.find(id);
    if (profile.status === 'REJECTED')
      throw new ConflictException('Este vendedor já foi rejeitado');
    return this.summary(
      await this.prisma.sellerProfile.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectionReason: motivo,
          reviewedAt: new Date(),
        },
      }),
    );
  }

  private async find(id: string) {
    const profile = await this.prisma.sellerProfile.findUnique({
      where: { id },
    });
    if (!profile) throw new NotFoundException('Vendedor não encontrado');
    return profile;
  }

  private summary(p: {
    id: string;
    status: SellerStatus;
    rejectionReason: string | null;
    reviewedAt: Date | null;
  }) {
    return {
      id: p.id,
      status: p.status,
      rejectionReason: p.rejectionReason,
      reviewedAt: p.reviewedAt,
    };
  }
}
