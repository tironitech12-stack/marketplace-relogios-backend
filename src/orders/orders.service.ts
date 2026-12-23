/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { CheckoutDto } from './dto/checkout.dto';
import { priceShipping } from './shipping.service';
import { deliveryEstimate } from './delivery-estimate';

export const RESERVATION_MINUTES = 30;
const MINUTE = 60_000;
/** Prazo de arrependimento: o repasse só sai depois dele. */
export const PAYOUT_HOLD_DAYS = 7;

const ORDER_INCLUDE = { items: true, seller: true, returnRequest: true, sellerReview: true } as const;

/** Visão do cliente: tudo do próprio pedido, sem dados privados da loja além do nome. */
export function toCustomerOrder(o: any) {
  return {
    id: o.id,
    status: o.status,
    returnStatus: o.returnRequest?.status ?? null,
    reviewStatus: o.sellerReview?.status ?? null,
    seller: { id: o.sellerId, storeName: o.seller?.storeName },
    items: (o.items as any[]).map((i) => ({
      listingId: i.listingId,
      title: i.title,
      brand: i.brand,
      unitPriceCents: i.unitPriceCents,
      shippingCents: i.shippingCents,
      quantity: i.quantity,
    })),
    subtotalCents: o.subtotalCents,
    couponCode: o.couponCode ?? null,
    discountCents: o.discountCents ?? 0,
    shippingCents: o.shippingCents,
    shippingMinDays: o.shippingMinDays,
    shippingMaxDays: o.shippingMaxDays,
    estimatedDelivery: deliveryEstimate(o.shippedAt, o.shippingMinDays, o.shippingMaxDays),
    totalCents: o.totalCents,
    commissionBps: o.commissionBps,
    commissionCents: o.commissionCents,
    sellerNetCents: o.sellerNetCents,
    recipientName: o.recipientName,
    phone: o.phone,
    zipCode: o.zipCode,
    street: o.street,
    streetNumber: o.streetNumber,
    complement: o.complement,
    district: o.district,
    city: o.city,
    state: o.state,
    expiresAt: o.expiresAt,
    paidAt: o.paidAt,
    shippedAt: o.shippedAt,
    trackingCode: o.trackingCode,
    trackingUpdatedAt: o.trackingUpdatedAt,
    saleInvoiceKey: o.saleInvoiceKey,
    deliveredAt: o.deliveredAt,
    payoutReleaseAt: o.payoutReleaseAt,
    cancelledAt: o.cancelledAt,
    cancelReason: o.cancelReason,
    createdAt: o.createdAt,
  };
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Fecha o carrinho: um pedido por loja, estoque baixado de forma atômica; tudo ou nada. */
  async checkout(userId: string, dto: CheckoutDto, paymentSessionId?: string) {
    await this.expireUnpaid(); // libera reservas vencidas antes de disputar estoque
    const bps = this.config.get<number>('COMMISSION_BPS') ?? 1200;
    const now = new Date();
    const created = await this.prisma.$transaction(async (tx) => {
      const rows: any[] = await tx.cartItem.findMany({
        where: { userId },
        include: { listing: { include: { seller: true } } } as never,
        orderBy: { createdAt: 'asc' },
      });
      if (rows.length === 0)
        throw new BadRequestException('Seu carrinho está vazio');

      const bySeller = new Map<string, any[]>();
      for (const row of rows) {
        const l = row.listing;
        const sellable =
          l.status === 'ACTIVE' && l.seller.status === 'APPROVED';
        const { count } = sellable
          ? await tx.listing.updateMany({
              where: {
                id: l.id,
                status: 'ACTIVE',
                stock: { gte: row.quantity },
              },
              data: { stock: { decrement: row.quantity } },
            })
          : { count: 0 };
        if (count === 0)
          throw new ConflictException(
            `"${l.title}" não está mais disponível na quantidade pedida`,
          );
        const list = bySeller.get(l.sellerId) ?? [];
        list.push(row);
        bySeller.set(l.sellerId, list);
      }

      let coupon: { code: string; percentOff: number } | null = null;
      if (dto.couponCode) {
        const found = await tx.coupon.findUnique({ where: { code: dto.couponCode } });
        if (!found || !found.active || found.expiresAt <= now)
          throw new BadRequestException('Cupom inválido ou vencido');
        const { count } = await tx.coupon.updateMany({
          where: { id: found.id, active: true, expiresAt: { gt: now }, usedCount: { lte: found.maxUses - bySeller.size } },
          data: { usedCount: { increment: bySeller.size } },
        });
        if (count === 0) throw new BadRequestException('Cupom esgotado');
        coupon = { code: found.code, percentOff: found.percentOff };
      }

      const zones = await tx.shippingZone.findMany({ where: { sellerId: { in: [...bySeller.keys()] } }, orderBy: { cepStart: 'asc' } });
      const quotes = new Map([...bySeller].map(([sellerId, lines]) => [sellerId, priceShipping(dto.zipCode, lines, zones.filter(zone => zone.sellerId === sellerId))]));
      if ([...quotes.values()].some(quote => !quote.available)) throw new BadRequestException('Uma loja não atende o CEP informado');
      const quotedShipping = [...quotes.values()].reduce((sum, quote) => sum + (quote.shippingCents ?? 0), 0);
      if (dto.shippingQuoteCents !== undefined && quotedShipping !== dto.shippingQuoteCents)
        throw new ConflictException('O frete mudou. Confira a nova cotação antes de pagar');

      const orders: any[] = [];
      for (const [sellerId, lines] of bySeller) {
        const subtotal = lines.reduce(
          (n, r) => n + r.listing.priceCents * r.quantity,
          0,
        );
        const quote = quotes.get(sellerId)!;
        const shipping = quote.shippingCents!;
        const discount = coupon ? Math.floor((subtotal * coupon.percentOff) / 100) : 0;
        const discountedSubtotal = subtotal - discount;
        const total = discountedSubtotal + shipping;
        const commission = Math.floor((discountedSubtotal * bps) / 10_000);
        orders.push(
          await tx.order.create({
            data: {
              buyerId: userId,
              paymentSessionId,
              sellerId,
              subtotalCents: subtotal,
              couponCode: coupon?.code ?? null,
              discountCents: discount,
              shippingCents: shipping,
              shippingMinDays: quote.minDays,
              shippingMaxDays: quote.maxDays,
              totalCents: total,
              commissionBps: bps,
              commissionCents: commission,
              sellerNetCents: total - commission,
              recipientName: dto.recipientName,
              phone: dto.phone,
              zipCode: dto.zipCode,
              street: dto.street,
              streetNumber: dto.streetNumber,
              complement: dto.complement ?? null,
              district: dto.district,
              city: dto.city,
              state: dto.state,
              expiresAt: new Date(now.getTime() + RESERVATION_MINUTES * MINUTE),
              items: {
                create: lines.map((r, index) => ({
                  listingId: r.listingId,
                  title: r.listing.title,
                  brand: r.listing.brand,
                  unitPriceCents: r.listing.priceCents,
                  shippingCents: quote.mode === 'ZONE' ? (index === 0 ? shipping : 0) : r.listing.shippingCents,
                  quantity: r.quantity,
                })),
              },
            },
            include: ORDER_INCLUDE,
          }),
        );
      }
      if (dto.expectedTotalCents !== undefined && orders.reduce((sum, order) => sum + order.totalCents, 0) !== dto.expectedTotalCents)
        throw new ConflictException('O total da compra mudou. Confira a sacola antes de pagar');
      await tx.cartItem.deleteMany({ where: { userId } });
      return orders;
    });
    return { orders: created.map(toCustomerOrder) };
  }

  /** Cancela pedidos não pagos vencidos e devolve o estoque. Idempotente. */
  async expireUnpaid(now = new Date()): Promise<number> {
    const due: any[] = await this.prisma.order.findMany({
      where: { status: 'PENDING_PAYMENT', expiresAt: { lte: now } },
    });
    let cancelled = 0;
    for (const o of due) {
      if (o.paymentSessionId) continue;
      if (
        await this.cancelAndRestock(
          o.id,
          'Pagamento não confirmado no prazo',
          now,
        )
      )
        cancelled++;
    }
    return cancelled;
  }

  /** Chamado pela confirmação de pagamento (webhook do Asaas, na próxima etapa). */
  async markPaid(orderId: string, now = new Date()) {
    const { count } = await this.prisma.order.updateMany({
      where: { id: orderId, status: 'PENDING_PAYMENT' },
      data: { status: 'PAID', paidAt: now },
    });
    if (count === 0)
      throw new ConflictException('Pedido não está aguardando pagamento');
  }

  async list(userId: string) {
    const rows = await this.prisma.order.findMany({
      where: { buyerId: userId },
      include: ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toCustomerOrder);
  }

  async get(userId: string, id: string) {
    return toCustomerOrder(await this.mineOrFail(userId, id));
  }

  async cancel(userId: string, id: string) {
    const o = await this.mineOrFail(userId, id);
    if (o.paymentSessionId)
      throw new ConflictException('Este pedido tem uma cobrança ativa. Contate o suporte para cancelar a compra.');
    const ok = await this.cancelAndRestock(o.id, 'Cancelado pelo cliente');
    if (!ok)
      throw new ConflictException(
        'Só é possível cancelar pedidos que ainda aguardam pagamento',
      );
    return this.get(userId, id);
  }

  /** Cliente confirma o recebimento; o repasse ao vendedor só é liberado 7 dias depois. */
  async confirmDelivery(userId: string, id: string, now = new Date()) {
    await this.mineOrFail(userId, id);
    const { count } = await this.prisma.order.updateMany({
      where: { id, buyerId: userId, status: 'SHIPPED' },
      data: {
        status: 'DELIVERED',
        deliveredAt: now,
        payoutReleaseAt: new Date(
          now.getTime() + PAYOUT_HOLD_DAYS * 86_400_000,
        ),
      },
    });
    if (count === 0)
      throw new ConflictException(
        'Só é possível confirmar a entrega de pedidos enviados',
      );
    return this.get(userId, id);
  }

  private async mineOrFail(userId: string, id: string) {
    const o = await this.prisma.order.findFirst({
      where: { id, buyerId: userId },
      include: ORDER_INCLUDE,
    });
    if (!o) throw new NotFoundException('Pedido não encontrado');
    return o;
  }

  /** Só quem vencer a troca de estado devolve o estoque (evita devolução em dobro). */
  private cancelAndRestock(id: string, reason: string, now = new Date()) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id, status: 'PENDING_PAYMENT' },
        data: { status: 'CANCELLED', cancelledAt: now, cancelReason: reason },
      });
      if (count === 0) return false;
      const o: any = await tx.order.findFirst({
        where: { id },
        include: { items: true } as never,
      });
      for (const it of o.items)
        await tx.listing.updateMany({
          where: { id: it.listingId },
          data: { stock: { increment: it.quantity } },
        });
      if (o.couponCode)
        await tx.coupon.updateMany({ where: { code: o.couponCode, usedCount: { gte: 1 } }, data: { usedCount: { decrement: 1 } } });
      return true;
    });
  }

  async cancelPaymentSessionOrders(sessionId: string, reason: string) {
    const orders = await this.prisma.order.findMany({ where: { paymentSessionId: sessionId } });
    for (const order of orders) await this.cancelAndRestock(order.id, reason);
  }
}
