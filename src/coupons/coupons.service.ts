import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCouponDto } from './dto/coupon.dto';

@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async create(dto: CreateCouponDto) {
    const expiresAt = new Date(dto.expiresAt);
    if (expiresAt <= new Date()) throw new BadRequestException('A validade deve ser futura');
    const existing = await this.prisma.coupon.findUnique({ where: { code: dto.code } });
    if (existing) throw new ConflictException('Já existe um cupom com esse código');
    return this.prisma.coupon.create({ data: { code: dto.code, percentOff: dto.percentOff, expiresAt, maxUses: dto.maxUses } });
  }

  async setActive(id: string, active: boolean) {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Cupom não encontrado');
    return this.prisma.coupon.update({ where: { id }, data: { active } });
  }

  async validate(code: string) {
    const coupon = await this.prisma.coupon.findUnique({ where: { code } });
    if (!coupon || !coupon.active || coupon.expiresAt <= new Date() || coupon.usedCount >= coupon.maxUses)
      throw new BadRequestException('Cupom inválido, vencido ou esgotado');
    return { code: coupon.code, percentOff: coupon.percentOff, expiresAt: coupon.expiresAt, remainingUses: coupon.maxUses - coupon.usedCount };
  }
}
