import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateShippingZoneDto } from './dto/shipping-zone.dto';

type Zone = { cepStart: string; cepEnd: string; priceCents: number; minDays: number; maxDays: number };
type Line = { listing: { sellerId: string; priceCents: number; shippingCents: number }; quantity: number };

export function priceShipping(zipCode: string, lines: Line[], zones: Zone[]) {
  if (!/^\d{8}$/.test(zipCode)) throw new BadRequestException('Informe um CEP com 8 dígitos');
  if (!zones.length) return { available: true, shippingCents: lines.reduce((sum, line) => sum + line.listing.shippingCents, 0), minDays: null, maxDays: null, mode: 'LEGACY' as const };
  const zone = zones.find(item => item.cepStart <= zipCode && item.cepEnd >= zipCode);
  if (!zone) return { available: false, shippingCents: null, minDays: null, maxDays: null, mode: 'ZONE' as const };
  return { available: true, shippingCents: zone.priceCents, minDays: zone.minDays, maxDays: zone.maxDays, mode: 'ZONE' as const };
}

@Injectable()
export class ShippingService {
  constructor(private readonly prisma: PrismaService) {}

  private async seller(userId: string) {
    const seller = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Loja não encontrada');
    return seller;
  }

  async zones(userId: string) {
    const seller = await this.seller(userId);
    return this.prisma.shippingZone.findMany({ where: { sellerId: seller.id }, orderBy: { cepStart: 'asc' } });
  }

  async addZone(userId: string, dto: CreateShippingZoneDto) {
    const seller = await this.seller(userId);
    if (dto.cepStart > dto.cepEnd || dto.minDays > dto.maxDays) throw new BadRequestException('Faixa de CEP ou prazo inválido');
    const overlap = await this.prisma.shippingZone.findFirst({ where: { sellerId: seller.id, cepStart: { lte: dto.cepEnd }, cepEnd: { gte: dto.cepStart } } });
    if (overlap) throw new ConflictException('Esta faixa de CEP sobrepõe outra faixa da sua loja');
    return this.prisma.shippingZone.create({ data: { sellerId: seller.id, ...dto } });
  }

  async removeZone(userId: string, id: string) {
    const seller = await this.seller(userId);
    const result = await this.prisma.shippingZone.deleteMany({ where: { id, sellerId: seller.id } });
    if (!result.count) throw new NotFoundException('Faixa de CEP não encontrada');
    return { removed: true };
  }

  async quote(userId: string, zipCode: string) {
    const cart = await this.prisma.cartItem.findMany({ where: { userId }, include: { listing: { include: { seller: true } } } });
    if (!cart.length) throw new BadRequestException('Sua sacola está vazia');
    const sellerIds = [...new Set(cart.map(row => row.listing.sellerId))];
    const zones = await this.prisma.shippingZone.findMany({ where: { sellerId: { in: sellerIds } }, orderBy: { cepStart: 'asc' } });
    const groups = sellerIds.map(sellerId => {
      const lines = cart.filter(row => row.listing.sellerId === sellerId);
      const quote = priceShipping(zipCode, lines, zones.filter(zone => zone.sellerId === sellerId));
      return { sellerId, storeName: lines[0].listing.seller.storeName, ...quote };
    });
    return { zipCode, groups, available: groups.every(group => group.available), shippingCents: groups.every(group => group.available) ? groups.reduce((sum, group) => sum + (group.shippingCents || 0), 0) : null };
  }
}
