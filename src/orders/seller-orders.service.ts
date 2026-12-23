/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isValidNfeKey, normalizeNfeKey } from '../listings/rules/nfe-key';
import { PrismaService } from '../prisma/prisma.service';
import { ShipOrderDto, UpdateTrackingDto } from './dto/order-ops.dto';
import { deliveryEstimate } from './delivery-estimate';

const INCLUDE = { items: true, returnRequest: true } as const;
/** Endereço e telefone do comprador só são liberados à loja depois do pagamento. */
const ADDRESS_VISIBLE = ['PAID', 'SHIPPED', 'DELIVERED'];

function toSellerOrder(o: any) {
  const base = {
    id: o.id,
    status: o.status,
    returnStatus: o.returnRequest?.status ?? null,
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
  if (!ADDRESS_VISIBLE.includes(o.status)) return base;
  return {
    ...base,
    recipientName: o.recipientName,
    phone: o.phone,
    zipCode: o.zipCode,
    street: o.street,
    streetNumber: o.streetNumber,
    complement: o.complement,
    district: o.district,
    city: o.city,
    state: o.state,
  };
}

@Injectable()
export class SellerOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  private async profile(userId: string) {
    const p = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!p) throw new NotFoundException('Você ainda não tem uma loja');
    return p;
  }

  async list(userId: string) {
    const p = await this.profile(userId);
    const rows = await this.prisma.order.findMany({
      where: { sellerId: p.id },
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toSellerOrder);
  }

  async get(userId: string, id: string) {
    const p = await this.profile(userId);
    const o = await this.prisma.order.findFirst({
      where: { id, sellerId: p.id },
      include: INCLUDE,
    });
    if (!o) throw new NotFoundException('Pedido não encontrado');
    return toSellerOrder(o);
  }

  async ship(userId: string, id: string, dto: ShipOrderDto) {
    const p = await this.profile(userId);
    const owned = await this.prisma.order.findFirst({
      where: { id, sellerId: p.id },
    });
    if (!owned) throw new NotFoundException('Pedido não encontrado');
    const isCnpj = p.document.replace(/\D/g, '').length === 14;
    const rawKey = dto.invoiceKey?.trim();
    if (isCnpj && !rawKey)
      throw new BadRequestException(
        'Informe a chave da NF-e da venda (44 dígitos)',
      );
    if (rawKey && !isValidNfeKey(rawKey))
      throw new BadRequestException('A chave da NF-e informada é inválida');
    const { count } = await this.prisma.order.updateMany({
      where: { id, sellerId: p.id, status: 'PAID' },
      data: {
        status: 'SHIPPED',
        shippedAt: new Date(),
        trackingCode: dto.trackingCode,
        trackingUpdatedAt: new Date(),
        saleInvoiceKey: rawKey ? normalizeNfeKey(rawKey) : null,
      },
    });
    if (count === 0)
      throw new ConflictException(
        'Só é possível enviar pedidos pagos que ainda não foram enviados',
      );
    return this.get(userId, id);
  }

  async updateTracking(userId: string, id: string, dto: UpdateTrackingDto) {
    const p = await this.profile(userId);
    const { count } = await this.prisma.order.updateMany({
      where: { id, sellerId: p.id, status: 'SHIPPED' },
      data: { trackingCode: dto.trackingCode, trackingUpdatedAt: new Date() },
    });
    if (count === 0)
      throw new ConflictException('Só é possível corrigir o rastreio de um pedido enviado da sua loja');
    return this.get(userId, id);
  }
}
