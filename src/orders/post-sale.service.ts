import { BadGatewayException, BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { RequestReturnDto, ReviewSellerDto } from './dto/post-sale.dto';

const DAY = 86_400_000;

@Injectable()
export class PostSaleService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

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
    const request = await this.prisma.returnRequest.findUnique({ where: { id }, include: { order: { include: { paymentSession: true } } } });
    if (!request) throw new NotFoundException('Solicitação não encontrada');
    if (request.status !== 'APPROVED' || !request.receivedAt) throw new ConflictException('Confirme o recebimento ou a conferência da devolução antes do estorno');
    const session = request.order.paymentSession;
    if (!session?.asaasPaymentId) throw new ConflictException('Pedido sem cobrança Asaas para conferir o estorno');
    const key = this.config.get<string>('ASAAS_API_KEY')?.trim();
    if (!key) throw new ServiceUnavailableException('Asaas não configurado');
    const base = this.config.get<string>('ASAAS_ENVIRONMENT') === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
    let refunds: { data?: { status?: string; value?: number }[] | null; hasMore?: boolean; totalCount?: number };
    try {
      const response = await fetch(`${base}/payments/${encodeURIComponent(session.asaasPaymentId)}/refunds?limit=100&offset=0`, { headers: { access_token: key, 'User-Agent': 'DialHarbor/1.0' }, signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new BadGatewayException(response.status === 401 || response.status === 403 ? 'Chave Asaas sem permissão PAYMENT_REFUND:READ' : `Asaas não retornou os estornos (${response.status})`);
      refunds = await response.json() as typeof refunds;
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      throw new ServiceUnavailableException('Não foi possível consultar os estornos no Asaas agora');
    }
    if (refunds.hasMore || (refunds.totalCount ?? 0) > 100 || (!Array.isArray(refunds.data) && (refunds.data !== null || (refunds.totalCount ?? 0) > 0))) throw new BadGatewayException('Lista de estornos incompleta no Asaas');
    const completedCents = (refunds.data ?? []).filter(row => row.status === 'DONE').reduce((sum, row) => sum + Math.round((row.value ?? -1) * 100), 0);
    const previous = await this.prisma.returnRequest.findMany({ where: { order: { paymentSessionId: session.id }, status: 'REFUNDED' }, select: { refundAmountCents: true } });
    if (previous.some(row => row.refundAmountCents === null)) throw new ConflictException('Estorno anterior sem valor auditado; revise a cobrança antes de continuar');
    const expected = previous.reduce((sum, row) => sum + (row.refundAmountCents ?? 0), 0) + request.order.totalCents;
    if (completedCents !== expected) throw new ConflictException('O valor de estornos concluídos no Asaas não confere com este pedido e os estornos já registrados');
    const result = await this.prisma.returnRequest.updateMany({ where: { id, status: 'APPROVED', receivedAt: { not: null } }, data: { status: 'REFUNDED', refundedAt: new Date(), refundReference: refundReference.trim(), refundAmountCents: request.order.totalCents } });
    if (!result.count) throw new ConflictException('A devolução deve estar aprovada antes de registrar o estorno');
    return this.prisma.returnRequest.findUnique({ where: { id } });
  }

  async confirmReturnReceipt(id: string, note?: string) {
    const result = await this.prisma.returnRequest.updateMany({ where: { id, status: 'APPROVED', receivedAt: null }, data: { receivedAt: new Date(), receivedNote: note?.trim() || null } });
    if (!result.count) throw new ConflictException('A devolução deve estar aprovada e ainda não conferida');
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
