import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RequestReturnDto, ReviewSellerDto } from './dto/post-sale.dto';

const DAY = 86_400_000;

@Injectable()
export class PostSaleService {
  constructor(private readonly prisma: PrismaService) {}

  async requestReturn(buyerId: string, orderId: string, dto: RequestReturnDto) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, buyerId } });
    if (!order) throw new NotFoundException('Pedido não encontrado');
    if (!['PAID', 'SHIPPED', 'DELIVERED'].includes(order.status))
      throw new ConflictException('Somente pedidos pagos podem ter devolução solicitada');
    if (dto.reason === 'WITHDRAWAL' && order.deliveredAt && Date.now() > order.deliveredAt.getTime() + 7 * DAY)
      throw new ConflictException('O prazo de sete dias para arrependimento passou. Se houve problema com o produto, selecione defeito ou outro motivo.');
    try {
      return await this.prisma.returnRequest.create({ data: { orderId, reason: dto.reason, details: dto.details || null } });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Já existe uma solicitação para este pedido');
      throw error;
    }
  }

  async buyerReturns(buyerId: string) {
    return this.prisma.returnRequest.findMany({ where: { order: { buyerId } }, orderBy: { requestedAt: 'desc' } });
  }

  async sellerReturns(userId: string) {
    const seller = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Loja não encontrada');
    return this.prisma.returnRequest.findMany({ where: { order: { sellerId: seller.id } }, include: { order: { select: { id: true, items: true, totalCents: true, status: true } } }, orderBy: { requestedAt: 'desc' } });
  }

  async adminReturns() {
    return this.prisma.returnRequest.findMany({ include: { order: { include: { buyer: { select: { name: true, email: true } }, seller: { select: { storeName: true } }, paymentSession: { select: { asaasPaymentId: true } } } } }, orderBy: { requestedAt: 'desc' } });
  }

  async decideReturn(id: string, approve: boolean, note?: string) {
    const request = await this.prisma.returnRequest.findUnique({ where: { id }, include: { order: true } });
    if (!request) throw new NotFoundException('Solicitação não encontrada');
    if (request.status !== 'REQUESTED') throw new ConflictException('Solicitação já analisada');
    if (!approve && request.reason === 'WITHDRAWAL' && (!request.order.deliveredAt || request.requestedAt.getTime() <= request.order.deliveredAt.getTime() + 7 * DAY))
      throw new ConflictException('Não é possível recusar arrependimento solicitado dentro do prazo legal');
    if (!approve && !note?.trim()) throw new BadRequestException('Informe o motivo da recusa');
    const result = await this.prisma.returnRequest.updateMany({ where: { id, status: 'REQUESTED' }, data: { status: approve ? 'APPROVED' : 'REJECTED', adminNote: note || null, reviewedAt: new Date() } });
    if (!result.count) throw new ConflictException('Solicitação já analisada');
    return this.prisma.returnRequest.findUnique({ where: { id } });
  }

  async recordRefund(id: string, refundReference: string) {
    if (!refundReference?.trim() || refundReference.trim().length < 4) throw new BadRequestException('Informe a referência do estorno no Asaas');
    const result = await this.prisma.returnRequest.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'REFUNDED', refundedAt: new Date(), refundReference: refundReference.trim() } });
    if (!result.count) throw new ConflictException('A devolução deve estar aprovada antes de registrar o estorno');
    return this.prisma.returnRequest.findUnique({ where: { id } });
  }

  async reviewSeller(buyerId: string, orderId: string, dto: ReviewSellerDto) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, buyerId } });
    if (!order) throw new NotFoundException('Pedido não encontrado');
    if (order.status !== 'DELIVERED') throw new ConflictException('Confirme o recebimento antes de avaliar a loja');
    const returnRequest = await this.prisma.returnRequest.findUnique({ where: { orderId } });
    if (returnRequest && returnRequest.status !== 'REJECTED')
      throw new ConflictException('Aguarde a conclusão da devolução antes de avaliar');
    try {
      return await this.prisma.sellerReview.create({ data: { orderId, buyerId, sellerId: order.sellerId, rating: dto.rating, comment: dto.comment || null } });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Este pedido já foi avaliado');
      throw error;
    }
  }

  async buyerReviews(buyerId: string) {
    return this.prisma.sellerReview.findMany({ where: { buyerId }, orderBy: { createdAt: 'desc' } });
  }

  async sellerReviews(userId: string) {
    const seller = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Loja não encontrada');
    return this.prisma.sellerReview.findMany({ where: { sellerId: seller.id, status: 'PUBLISHED' }, select: { id: true, rating: true, comment: true, createdAt: true }, orderBy: { createdAt: 'desc' } });
  }

  async publicReviews(sellerId: string) {
    const rows = await this.prisma.sellerReview.findMany({ where: { sellerId, status: 'PUBLISHED' }, select: { id: true, rating: true, comment: true, createdAt: true }, orderBy: { createdAt: 'desc' } });
    return { count: rows.length, average: rows.length ? Math.round(rows.reduce((sum, row) => sum + row.rating, 0) * 10 / rows.length) / 10 : null, reviews: rows };
  }

  async adminReviews() {
    return this.prisma.sellerReview.findMany({ include: { buyer: { select: { name: true } }, seller: { select: { storeName: true } } }, orderBy: { createdAt: 'desc' } });
  }

  async moderateReview(id: string, publish: boolean, note?: string) {
    const result = await this.prisma.sellerReview.updateMany({ where: { id, status: 'PENDING' }, data: { status: publish ? 'PUBLISHED' : 'REJECTED', adminNote: note || null, reviewedAt: new Date() } });
    if (!result.count) throw new ConflictException('Avaliação já analisada ou inexistente');
    return this.prisma.sellerReview.findUnique({ where: { id } });
  }
}
