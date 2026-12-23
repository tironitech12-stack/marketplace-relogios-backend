import { BadGatewayException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeliveryIssue, Order, PaymentSession, PayoutDestination, Prisma, ReturnRequest, SellerPayout } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RecordPayoutDto } from './dto/finance.dto';
import { destinationSnapshot } from './payout-destination.service';

type FinanceOrder = Order & { paymentSession: PaymentSession | null; returnRequest: ReturnRequest | null; deliveryIssue: DeliveryIssue | null; payout: SellerPayout | null; seller: { storeName: string; payoutDestination: PayoutDestination | null } };
type AsaasPayment = { id?: string; externalReference?: string; checkoutSession?: string | null; billingType?: string; value?: number; status?: string; deleted?: boolean; refunds?: { status?: string }[] | null; chargeback?: { status?: string } | null };
const ORDER_INCLUDE = { paymentSession: true, returnRequest: true, deliveryIssue: true, payout: true, seller: { select: { storeName: true, payoutDestination: true } } } as const;

function payoutState(order: FinanceOrder, now = new Date()) {
  if (order.payout && ((order.returnRequest && order.returnRequest.status !== 'REJECTED') || (order.deliveryIssue && order.deliveryIssue.status !== 'RESOLVED') || order.paymentSession?.status === 'REVIEW')) return 'PAYOUT_EXCEPTION';
  if (order.payout) return 'RECORDED';
  if (order.returnRequest && order.returnRequest.status !== 'REJECTED') return 'BLOCKED_RETURN';
  if (order.deliveryIssue && order.deliveryIssue.status !== 'RESOLVED') return 'BLOCKED_DELIVERY_ISSUE';
  if (order.status !== 'DELIVERED' || !order.deliveredAt) return 'AWAITING_DELIVERY';
  if (!order.payoutReleaseAt || order.payoutReleaseAt > now) return 'ON_HOLD';
  if (order.sellerNetCents <= 0 || !order.paymentSession?.asaasPaymentId || order.paymentSession.status !== 'PAID') return 'PAYMENT_REVIEW';
  if (order.seller.payoutDestination?.status !== 'VERIFIED') return 'DESTINATION_REVIEW';
  return 'READY_FOR_RECONCILIATION';
}

function present(order: FinanceOrder) {
  return {
    orderId: order.id, sellerId: order.sellerId, storeName: order.seller.storeName,
    paymentSessionId: order.paymentSession?.id ?? null,
    paymentCreatedAt: order.paymentSession?.createdAt ?? null,
    asaasPaymentId: order.paymentSession?.asaasPaymentId ?? null,
    paymentAmountCents: order.paymentSession?.amountCents ?? null,
    status: order.status, totalCents: order.totalCents, commissionCents: order.commissionCents,
    sellerNetCents: order.sellerNetCents, deliveredAt: order.deliveredAt,
    payoutReleaseAt: order.payoutReleaseAt, returnStatus: order.returnRequest?.status ?? null,
    deliveryIssueStatus: order.deliveryIssue?.status ?? null,
    refundAmountCents: order.returnRequest?.refundAmountCents ?? null,
    destination: order.seller.payoutDestination,
    payoutState: payoutState(order),
    payout: order.payout ? { id: order.payout.id, amountCents: order.payout.amountCents,
      asaasPaymentId: order.payout.asaasPaymentId, asaasCheckedAt: order.payout.asaasCheckedAt,
      transferReference: order.payout.transferReference, receiptUrl: order.payout.receiptUrl,
      destinationSnapshot: order.payout.destinationSnapshot, recordedAt: order.payout.recordedAt } : null,
  };
}

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  async adminList() {
    const orders = await this.prisma.order.findMany({
      where: { OR: [{ status: { in: ['PAID', 'SHIPPED', 'DELIVERED'] } }, { paidAt: { not: null } }, { payout: { isNot: null } }] }, include: ORDER_INCLUDE, orderBy: { createdAt: 'desc' },
    });
    return orders.map(present);
  }

  async sellerList(userId: string) {
    const seller = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Loja não encontrada');
    const orders = await this.prisma.order.findMany({
      where: { sellerId: seller.id, status: { in: ['PAID', 'SHIPPED', 'DELIVERED'] } }, include: ORDER_INCLUDE, orderBy: { createdAt: 'desc' },
    });
    return orders.map(present);
  }

  private async order(id: string) {
    const order = await this.prisma.order.findUnique({ where: { id }, include: ORDER_INCLUDE });
    if (!order) throw new NotFoundException('Pedido não encontrado');
    return order;
  }

  private async asaasPayment(order: FinanceOrder): Promise<AsaasPayment> {
    const session = order.paymentSession;
    if (!session?.asaasPaymentId || session.status !== 'PAID') throw new ConflictException('Pagamento do pedido precisa de conciliação');
    const key = this.config.get<string>('ASAAS_API_KEY')?.trim();
    if (!key) throw new ServiceUnavailableException('Asaas não configurado');
    const base = this.config.get<string>('ASAAS_ENVIRONMENT') === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
    let response: Response;
    try {
      response = await fetch(`${base}/payments/${encodeURIComponent(session.asaasPaymentId)}`, {
        headers: { access_token: key, 'User-Agent': 'DialHarbor/1.0' }, signal: AbortSignal.timeout(10_000),
      });
    } catch { throw new ServiceUnavailableException('Não foi possível consultar o Asaas agora'); }
    if (!response.ok) throw new BadGatewayException('Asaas não retornou a cobrança para conciliação');
    const payment = await response.json() as AsaasPayment;
    if (payment.id !== session.asaasPaymentId || payment.externalReference !== session.id ||
      Math.round((payment.value ?? -1) * 100) !== session.amountCents ||
      (session.asaasCheckoutId && payment.checkoutSession !== session.asaasCheckoutId) ||
      !['PIX', 'CREDIT_CARD', 'BOLETO'].includes(payment.billingType ?? ''))
      throw new ConflictException('Cobrança Asaas não confere com o pedido');
    return payment;
  }

  async reconcile(id: string) {
    const order = await this.order(id);
    const payment = await this.asaasPayment(order);
    const received = payment.status === 'RECEIVED' && !payment.deleted &&
      !payment.chargeback && !(payment.refunds ?? []).some(refund => refund.status !== 'CANCELLED');
    return { ...present(order), asaasStatus: payment.status ?? null, paymentReceived: received,
      asaasPaymentId: payment.id ?? null,
      eligible: payoutState(order) === 'READY_FOR_RECONCILIATION' && received };
  }

  async recordPayout(adminId: string, id: string, dto: RecordPayoutDto) {
    const check = await this.reconcile(id);
    if (!check.eligible) throw new ConflictException('Pedido ainda não está liberado para repasse');
    if (!check.asaasPaymentId) throw new ConflictException('Cobrança Asaas não identificada');
    if (check.destination?.version !== dto.destinationVersion) throw new ConflictException('Destino de repasse mudou; confira novamente');
    const asaasCheckedAt = new Date();
    const reference = dto.transferReference.trim();
    try {
      return await this.prisma.$transaction(async tx => {
        const order = await tx.order.findUniqueOrThrow({ where: { id }, include: ORDER_INCLUDE });
        if (payoutState(order) !== 'READY_FOR_RECONCILIATION') throw new ConflictException('Pedido não está liberado para repasse');
        const destination = order.seller.payoutDestination;
        if (!destination || destination.status !== 'VERIFIED' || destination.version !== dto.destinationVersion)
          throw new ConflictException('Destino de repasse mudou; confira novamente');
        return tx.sellerPayout.create({ data: {
          orderId: id, amountCents: order.sellerNetCents, transferReference: reference,
          asaasPaymentId: check.asaasPaymentId!, asaasCheckedAt,
          destinationSnapshot: destinationSnapshot(destination), receiptUrl: dto.receiptUrl?.trim() || null,
          recordedById: adminId, note: dto.note?.trim() || null,
        } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Pedido ou referência de transferência já registrados');
      throw error;
    }
  }
}
