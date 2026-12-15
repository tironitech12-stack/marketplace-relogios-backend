import { Injectable, NotFoundException } from '@nestjs/common';
import type { SellerStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateContactDto } from './dto/update-contact.dto';

export type MySellerProfile = {
  storeName: string;
  document: string;
  description: string;
  status: SellerStatus;
  rejectionReason: string | null;
  phone: string | null;
  zipCode: string | null;
  street: string | null;
  streetNumber: string | null;
  complement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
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
      phone: p.phone,
      zipCode: p.zipCode,
      street: p.street,
      streetNumber: p.streetNumber,
      complement: p.complement,
      district: p.district,
      city: p.city,
      state: p.state,
    };
  }

  async updateContact(userId: string, dto: UpdateContactDto) {
    const p = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!p) throw new NotFoundException('Você ainda não tem uma loja');
    await this.prisma.sellerProfile.update({
      where: { id: p.id },
      data: { ...dto, complement: dto.complement ?? null },
    });
    return this.getMine(userId);
  }
}
