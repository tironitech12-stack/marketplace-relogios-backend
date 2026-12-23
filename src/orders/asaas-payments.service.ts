import { timingSafeEqual } from 'node:crypto';
import {
  BadGatewayException, BadRequestException, ConflictException, ForbiddenException,
  HttpException, Injectable, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentCheckoutDto } from './dto/payment-checkout.dto';
import { OrdersService } from './orders.service';
import { priceShipping } from './shipping.service';

const API_URLS = { production: 'https://api.asaas.com/v3', sandbox: 'https://api-sandbox.asaas.com/v3' } as const;
const MIN_ASAAS_PAYMENT_CENTS = 1000;
type AsaasCustomer = { id?: string };
type AsaasPayment = {
  id?: string; invoiceUrl?: string; status?: string; value?: number;
  externalReference?: string; billingType?: string; checkoutSession?: string;
};
type AsaasCheckout = { id?: string; link?: string; status?: string; externalReference?: string; billingTypes?: string[] };
type WebhookEvent = { id?: string; event?: string; payment?: { id?: string }; checkout?: { id?: string } };
type AsaasPixCode = { encodedImage?: string; payload?: string; expirationDate?: string };
type AsaasPaymentList = { data?: AsaasPayment[]; totalCount?: number };

export function isSafeCheckoutUrl(raw: string | undefined, checkoutId: string): boolean {
  try {
    const url = new URL(raw ?? '');
    return url.protocol === 'https:' &&
      ['asaas.com', 'sandbox.asaas.com'].includes(url.hostname) &&
      (url.pathname === '/checkoutSession/show' && url.searchParams.get('id') === checkoutId ||
        /^\/(?:\d+\/)?checkoutSession\/show\/[a-zA-Z0-9-]+$/.test(url.pathname) &&
        url.pathname.endsWith(`/${checkoutId}`));
  } catch { return false; }
}

@Injectable()
export class AsaasPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly orders: OrdersService,
  ) {}

  isReady() {
    return Boolean(this.config.get<string>('ASAAS_API_KEY')?.trim() &&
      this.config.get<string>('ASAAS_WEBHOOK_TOKEN')?.trim());
  }

  capabilities() { return { enabled: this.isReady(), methods: ['PIX', 'CREDIT_CARD', 'BOLETO'] }; }

  async pixCode(userId: string, sessionId: string) {
    const session = await this.prisma.paymentSession.findFirst({ where: { id: sessionId, buyerId: userId } });
    if (!session) throw new NotFoundException('Cobrança não encontrada');
    if (session.method !== 'PIX' || !session.asaasPaymentId || !['READY', 'PAID'].includes(session.status))
      throw new ConflictException('Código Pix ainda não está disponível para esta cobrança');
    const code = await this.api<AsaasPixCode>(`/payments/${encodeURIComponent(session.asaasPaymentId)}/pixQrCode`);
    if (!code.payload || !code.encodedImage || !/^[A-Za-z0-9+/=]+$/.test(code.encodedImage) || code.encodedImage.length > 1_000_000)
      throw new BadGatewayException('Asaas não retornou um QR Code Pix válido');
    return { encodedImage: code.encodedImage, payload: code.payload, expirationDate: code.expirationDate ?? null, status: session.status, amountCents: session.amountCents };
  }

  async sessionStatus(userId: string, sessionId: string) {
    const session = await this.prisma.paymentSession.findFirst({ where: { id: sessionId, buyerId: userId }, select: { status: true, method: true, amountCents: true, orders: { select: { id: true, status: true } } } });
    if (!session) throw new NotFoundException('Cobrança não encontrada');
    return session;
  }

  async cancelPix(userId: string, sessionId: string) {
    const session = await this.prisma.paymentSession.findFirst({ where: { id: sessionId, buyerId: userId } });
    if (!session) throw new NotFoundException('Cobrança não encontrada');
    if (session.method !== 'PIX' || session.status !== 'READY' || !session.asaasPaymentId)
      throw new ConflictException('Esta cobrança não pode ser cancelada pelo comprador');
    const payment = await this.api<AsaasPayment>(`/payments/${encodeURIComponent(session.asaasPaymentId)}`);
    if (payment.id !== session.asaasPaymentId || payment.externalReference !== session.id ||
      payment.billingType !== 'PIX' || Math.round((payment.value ?? -1) * 100) !== session.amountCents ||
      !['PENDING', 'OVERDUE'].includes(payment.status || ''))
      throw new ConflictException('A cobrança não está mais aguardando pagamento. Confira seus pedidos.');
    await this.api(`/payments/${encodeURIComponent(session.asaasPaymentId)}`, 'DELETE');
    await this.orders.cancelPaymentSessionOrders(session.id, 'Cobrança Pix cancelada pelo comprador');
    await this.prisma.paymentSession.updateMany({ where: { id: session.id, status: 'READY' }, data: { status: 'CANCELLED' } });
    return { cancelled: true };
  }

  private async api<T>(path: string, method = 'GET', body?: object): Promise<T> {
    const key = this.config.get<string>('ASAAS_API_KEY')?.trim();
    if (!key) throw new ServiceUnavailableException('Pagamento ainda não configurado');
    let response: Response;
    try {
      const environment = this.config.get<string>('ASAAS_ENVIRONMENT') === 'sandbox' ? 'sandbox' : 'production';
      response = await fetch(`${API_URLS[environment]}${path}`, {
        method,
        headers: { 'access_token': key, 'Content-Type': 'application/json', 'User-Agent': 'DialHarbor/1.0' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(12_000),
      });
    } catch {
      throw new BadGatewayException('Não foi possível confirmar a comunicação com o Asaas');
    }
    if (!response.ok) {
      const operation = path === '/customers' ? 'cadastro do pagador' : path === '/payments' ? 'criação da cobrança' : path === '/checkouts' ? 'criação do checkout de cartão' : method === 'DELETE' ? 'cancelamento da cobrança anterior' : 'consulta da cobrança';
      let detail = '';
      if ([400, 422].includes(response.status)) {
        try {
          const data = await response.json() as { errors?: { description?: string }[] };
          detail = data.errors?.map(error => error.description?.trim()).filter(Boolean).slice(0, 2).join(' · ').slice(0, 350) || '';
        } catch { /* Resposta inválida do provedor. */ }
      }
      throw new BadGatewayException(detail ? `Asaas recusou ${operation}: ${detail}` : `Asaas recusou ${operation} (${response.status})`);
    }
    return response.json() as Promise<T>;
  }

  async checkout(userId: string, dto: PaymentCheckoutDto) {
    if (!this.isReady()) throw new ServiceUnavailableException('Pagamento ainda não configurado');
    const existing = await this.prisma.paymentSession.findUnique({
      where: { buyerId_requestKey: { buyerId: userId, requestKey: dto.requestKey } },
    });
    if (existing) {
      if (existing.status === 'READY' && existing.invoiceUrl)
        return { invoiceUrl: existing.invoiceUrl, paymentSessionId: existing.id };
      if (existing.status === 'CANCELLED')
        throw new ConflictException({ code: 'CHECKOUT_RETRY', message: 'A tentativa anterior foi encerrada. Clique novamente para continuar.' });
      if (existing.status === 'REVIEW' && !existing.asaasPaymentId && !existing.asaasCheckoutId && existing.amountCents === 0) {
        const orderCount = await this.prisma.order.count({ where: { paymentSessionId: existing.id } });
        if (orderCount === 0) {
          await this.prisma.paymentSession.updateMany({
            where: { id: existing.id, status: 'REVIEW', asaasPaymentId: null, asaasCheckoutId: null },
            data: { status: 'CANCELLED' },
          });
          throw new ConflictException({ code: 'CHECKOUT_RETRY', message: 'A tentativa anterior não criou pedido nem cobrança. Clique novamente para continuar.' });
        }
      }
      if (existing.status === 'REVIEW' && existing.method !== 'CREDIT_CARD' && !existing.asaasPaymentId &&
        Date.now() - existing.createdAt.getTime() > 2 * 60_000) {
        const found = await this.api<AsaasPaymentList>(`/payments?externalReference=${encodeURIComponent(existing.id)}&limit=2`);
        if (found.totalCount === 0 && found.data?.length === 0) {
          await this.orders.cancelPaymentSessionOrders(existing.id, 'Cobrança não criada no Asaas');
          await this.prisma.paymentSession.updateMany({
            where: { id: existing.id, status: 'REVIEW', asaasPaymentId: null },
            data: { status: 'CANCELLED' },
          });
          throw new ConflictException({ code: 'CHECKOUT_RETRY', message: 'A tentativa anterior não gerou cobrança. Pedido cancelado e estoque liberado. Clique novamente para tentar com os dados atuais.' });
        }
      }
      throw new ConflictException('Esta tentativa de compra já está em processamento. Confira seus pedidos antes de tentar novamente.');
    }
    const activePix = await this.prisma.paymentSession.findFirst({
      where: { buyerId: userId, method: 'PIX', status: 'READY', asaasPaymentId: { not: null } },
      orderBy: { createdAt: 'desc' },
    });
    if (activePix)
      throw new ConflictException({ code: 'ACTIVE_PIX', paymentSessionId: activePix.id,
        message: 'Você já tem um Pix aguardando pagamento. Confira ou cancele essa cobrança antes de escolher outra forma de pagamento.' });
    const cart = await this.prisma.cartItem.findMany({
      where: { userId }, include: { listing: true },
    });
    if (cart.length) {
      const subtotal = cart.reduce((sum, item) => sum + item.listing.priceCents * item.quantity, 0);
      const sellerIds = [...new Set(cart.map(item => item.listing.sellerId))];
      const zones = await this.prisma.shippingZone.findMany({ where: { sellerId: { in: sellerIds } }, orderBy: { cepStart: 'asc' } });
      const shipping = sellerIds.reduce((sum, sellerId) => {
        const quote = priceShipping(dto.zipCode, cart.filter(item => item.listing.sellerId === sellerId), zones.filter(zone => zone.sellerId === sellerId));
        if (!quote.available) throw new BadRequestException('Uma loja não atende o CEP informado');
        return sum + quote.shippingCents!;
      }, 0);
      if (dto.shippingQuoteCents !== undefined && dto.shippingQuoteCents !== shipping)
        throw new ConflictException('O frete mudou. Confira a nova cotação antes de pagar');
      const coupon = dto.couponCode ? await this.prisma.coupon.findUnique({ where: { code: dto.couponCode } }) : null;
      const discount = coupon?.active && coupon.expiresAt > new Date()
        ? Math.floor(subtotal * coupon.percentOff / 100) : 0;
      if (dto.expectedTotalCents !== undefined && dto.expectedTotalCents !== subtotal - discount + shipping)
        throw new ConflictException('O total da compra mudou. Confira a sacola antes de pagar');
      if (subtotal - discount + shipping < MIN_ASAAS_PAYMENT_CENTS)
        throw new BadRequestException('O Asaas exige um valor mínimo de R$ 10,00 por cobrança. Ajuste o carrinho antes de continuar.');
    }
    const session = await this.prisma.paymentSession.create({
      data: { buyerId: userId, requestKey: dto.requestKey, method: dto.method },
    });
    try {
      const buyer = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
      const customer = await this.api<AsaasCustomer>('/customers', 'POST', {
        name: buyer.name, email: buyer.email, cpfCnpj: dto.document,
        mobilePhone: dto.phone, externalReference: userId, notificationDisabled: true,
        address: dto.street, addressNumber: dto.streetNumber,
        complement: dto.complement || undefined, province: dto.district,
        postalCode: dto.zipCode,
      });
      if (!customer.id) throw new BadGatewayException('Asaas não retornou o identificador do cliente');
      await this.prisma.paymentSession.update({ where: { id: session.id }, data: { asaasCustomerId: customer.id } });

      const result = await this.orders.checkout(userId, dto, session.id);
      const amountCents = result.orders.reduce((sum, order) => sum + order.totalCents, 0);
      if (amountCents <= 0) throw new ConflictException('Valor da compra inválido');
      await this.prisma.paymentSession.update({ where: { id: session.id }, data: { amountCents } });
      if (dto.method === 'CREDIT_CARD') {
        const checkout = await this.api<AsaasCheckout>('/checkouts', 'POST', {
          billingTypes: ['CREDIT_CARD'], chargeTypes: ['DETACHED'], minutesToExpire: 25,
          externalReference: session.id, customer: customer.id,
          callback: {
            successUrl: `${this.config.get<string>('APP_PUBLIC_URL') ?? 'https://marketplace-relogios12.vercel.app'}/pedidos`,
            cancelUrl: `${this.config.get<string>('APP_PUBLIC_URL') ?? 'https://marketplace-relogios12.vercel.app'}/pedidos`,
            expiredUrl: `${this.config.get<string>('APP_PUBLIC_URL') ?? 'https://marketplace-relogios12.vercel.app'}/pedidos`,
          },
          items: [{ name: 'Compra DialHarbor', quantity: 1, value: amountCents / 100 }],
        });
        if (!checkout.id || !/^[a-zA-Z0-9-]{20,80}$/.test(checkout.id))
          throw new BadGatewayException('Asaas não retornou um checkout válido');
        const checkoutUrl = this.config.get<string>('ASAAS_ENVIRONMENT') === 'sandbox'
          ? checkout.link
          : `https://asaas.com/checkoutSession/show?id=${encodeURIComponent(checkout.id)}`;
        if (!isSafeCheckoutUrl(checkoutUrl, checkout.id))
          throw new BadGatewayException('Asaas não retornou um link de checkout seguro');
        await this.prisma.paymentSession.updateMany({
          where: { id: session.id, status: { in: ['CREATING', 'REVIEW'] } },
          data: { asaasCheckoutId: checkout.id, invoiceUrl: checkoutUrl, status: 'READY' },
        });
        return { invoiceUrl: checkoutUrl, paymentSessionId: session.id };
      }
      const due = new Date();
      due.setUTCDate(due.getUTCDate() + (dto.method === 'BOLETO' ? 3 : 1));
      const payment = await this.api<AsaasPayment>('/payments', 'POST', {
        customer: customer.id, billingType: dto.method, value: amountCents / 100,
        dueDate: due.toISOString().slice(0, 10), externalReference: session.id,
        description: `Compra DialHarbor ${session.id}`,
      });
      if (!payment.id || !payment.invoiceUrl || !/^https:\/\/([a-z0-9-]+\.)*asaas\.com\//i.test(payment.invoiceUrl))
        throw new BadGatewayException('Asaas não retornou uma fatura válida');
      await this.prisma.paymentSession.updateMany({
        where: { id: session.id, status: { in: ['CREATING', 'REVIEW'] } },
        data: { asaasPaymentId: payment.id, invoiceUrl: payment.invoiceUrl, status: 'READY' },
      });
      return { invoiceUrl: payment.invoiceUrl, paymentSessionId: session.id };
    } catch (error) {
      const orderCount = await this.prisma.order.count({ where: { paymentSessionId: session.id } });
      if (orderCount === 0) {
        await this.prisma.paymentSession.updateMany({
          where: { id: session.id, status: 'CREATING', asaasCheckoutId: null, asaasPaymentId: null },
          data: { status: 'CANCELLED' },
        });
        const message = error instanceof HttpException ? error.message : 'Não foi possível preparar o pedido. Tente novamente.';
        throw new ConflictException({ code: 'CHECKOUT_RETRY', message });
      }
      if (dto.method === 'CREDIT_CARD' && error instanceof BadGatewayException &&
        error.message.startsWith('Asaas recusou criação do checkout de cartão:')) {
        await this.orders.cancelPaymentSessionOrders(session.id, 'Checkout de cartão recusado pelo Asaas');
        await this.prisma.paymentSession.updateMany({
          where: { id: session.id, status: 'CREATING', asaasCheckoutId: null }, data: { status: 'CANCELLED' },
        });
        throw error;
      }
      // A chamada de criação pode ter chegado ao Asaas antes de falhar localmente.
      // Mantemos a reserva e exigimos conciliação; repetir poderia cobrar duas vezes.
      await this.prisma.paymentSession.updateMany({ where: { id: session.id, status: 'CREATING' }, data: { status: 'REVIEW' } });
      throw error;
    }
  }

  async webhook(headerToken: string | undefined, event: WebhookEvent) {
    const expected = this.config.get<string>('ASAAS_WEBHOOK_TOKEN')?.trim();
    const a = Buffer.from(headerToken || '');
    const b = Buffer.from(expected || '');
    if (!expected || a.length !== b.length || !timingSafeEqual(a, b))
      throw new ForbiddenException('Webhook não autorizado');
    if (event?.event?.startsWith('CHECKOUT_') && event.checkout?.id)
      return this.checkoutWebhook(event.event, event.checkout.id);
    if (!event?.id || !event?.payment?.id || !event?.event) return { received: true };
    let session = await this.prisma.paymentSession.findUnique({
      where: { asaasPaymentId: event.payment.id }, include: { orders: true },
    });
    if (!session) {
      // O webhook pode chegar antes de a resposta de POST /payments ser gravada.
      const early = await this.api<AsaasPayment>(`/payments/${encodeURIComponent(event.payment.id)}`);
      if (!early.externalReference) return { received: true };
      const candidate = await this.prisma.paymentSession.findUnique({
        where: { id: early.externalReference }, include: { orders: true },
      }).catch(() => null);
      if (!candidate) return { received: true };
      session = candidate;
      if (!candidate.asaasPaymentId)
        await this.prisma.paymentSession.update({ where: { id: candidate.id }, data: { asaasPaymentId: event.payment.id } });
    }
    if (!['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE', 'PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED'].includes(event.event))
      return { received: true };
    const payment = await this.api<AsaasPayment>(`/payments/${encodeURIComponent(event.payment.id)}`);
    if (payment.id !== (session.asaasPaymentId ?? event.payment.id) || payment.externalReference !== session.id ||
      Math.round((payment.value ?? -1) * 100) !== session.amountCents ||
      !['PIX', 'CREDIT_CARD', 'BOLETO'].includes(payment.billingType ?? '') ||
      (session.asaasCheckoutId && payment.checkoutSession !== session.asaasCheckoutId))
      throw new ConflictException('Cobrança Asaas não confere com a compra');

    if (['CONFIRMED', 'RECEIVED'].includes(payment.status || '')) {
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.paymentSession.findUniqueOrThrow({ where: { id: session.id }, include: { orders: true } });
        if (current.status === 'PAID') return;
        if (current.orders.length === 0 || current.orders.some(order => order.status !== 'PENDING_PAYMENT')) {
          await tx.paymentSession.update({ where: { id: session.id }, data: { status: 'REVIEW' } });
          return;
        }
        for (const order of current.orders) await tx.order.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: new Date() } });
        await tx.paymentSession.update({ where: { id: session.id }, data: { status: 'PAID' } });
      });
    } else if (payment.status === 'OVERDUE') {
      // Webhooks podem chegar repetidos ou fora de ordem. Um evento antigo de
      // vencimento nunca pode rebaixar uma sessão que já foi paga.
      const current = await this.prisma.paymentSession.findUnique({ where: { id: session.id } });
      if (current && ['CREATING', 'READY', 'REVIEW'].includes(current.status)) {
        await this.orders.cancelPaymentSessionOrders(session.id, 'Cobrança vencida no Asaas');
        await this.prisma.paymentSession.updateMany({
          where: { id: session.id, status: { in: ['CREATING', 'READY', 'REVIEW'] } },
          data: { status: 'CANCELLED' },
        });
      }
    } else if (['REFUNDED', 'CHARGEBACK_REQUESTED'].includes(payment.status || '')) {
      await this.prisma.paymentSession.update({ where: { id: session.id }, data: { status: 'REVIEW' } });
    }
    return { received: true };
  }

  private async checkoutWebhook(event: string, checkoutId: string) {
    if (!['CHECKOUT_PAID', 'CHECKOUT_CANCELED', 'CHECKOUT_EXPIRED'].includes(event))
      return { received: true };
    const session = await this.prisma.paymentSession.findUnique({ where: { asaasCheckoutId: checkoutId }, include: { orders: true } });
    if (!session || session.method !== 'CREDIT_CARD') return { received: true };
    const found = await this.api<AsaasPaymentList>(`/payments?checkoutSession=${encodeURIComponent(checkoutId)}&limit=10`);
    const payments = found.data ?? [];
    const paid = payments.find(payment => payment.checkoutSession === checkoutId && payment.billingType === 'CREDIT_CARD' &&
      Math.round((payment.value ?? -1) * 100) === session.amountCents && ['CONFIRMED', 'RECEIVED'].includes(payment.status ?? ''));
    if (paid?.id) {
      await this.prisma.$transaction(async tx => {
        const current = await tx.paymentSession.findUniqueOrThrow({ where: { id: session.id }, include: { orders: true } });
        if (current.status === 'PAID') return;
        if (!current.orders.length || current.orders.some(order => order.status !== 'PENDING_PAYMENT')) {
          await tx.paymentSession.update({ where: { id: session.id }, data: { status: 'REVIEW', asaasPaymentId: paid.id } });
          return;
        }
        for (const order of current.orders)
          await tx.order.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: new Date() } });
        await tx.paymentSession.update({ where: { id: session.id }, data: { status: 'PAID', asaasPaymentId: paid.id } });
      });
    } else if (event === 'CHECKOUT_PAID') {
      throw new ServiceUnavailableException('Pagamento do checkout ainda não disponível para conciliação');
    } else if (!payments.some(payment => ['CONFIRMED', 'RECEIVED'].includes(payment.status ?? ''))) {
      await this.orders.cancelPaymentSessionOrders(session.id, 'Checkout de cartão cancelado ou expirado no Asaas');
      await this.prisma.paymentSession.updateMany({ where: { id: session.id, status: 'READY' }, data: { status: 'CANCELLED' } });
    }
    return { received: true };
  }
}
