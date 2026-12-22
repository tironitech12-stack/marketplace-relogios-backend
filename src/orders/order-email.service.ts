import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

type Notice = { subject: string; message: string };

export function orderEmailContent(kind: string, storeName: string, trackingCode: string | null): Notice | null {
  const store = storeName || 'a loja';
  switch (kind) {
    case 'PAYMENT_CONFIRMED': return { subject: 'Pagamento confirmado | DialHarbor', message: `Seu pagamento foi confirmado. ${store} vai preparar o envio do pedido.` };
    case 'ORDER_SHIPPED': return { subject: 'Pedido enviado | DialHarbor', message: `Seu pedido de ${store} foi enviado.${trackingCode ? ` Código de rastreio: ${trackingCode}.` : ''}` };
    case 'TRACKING_UPDATED': return { subject: 'Rastreio atualizado | DialHarbor', message: `A loja ${store} atualizou o rastreio do seu pedido.${trackingCode ? ` Novo código: ${trackingCode}.` : ''}` };
    case 'RETURN_APPROVED': return { subject: 'Devolução aprovada | DialHarbor', message: 'Sua solicitação de devolução foi aprovada. Acompanhe as orientações e o andamento em Meus pedidos.' };
    case 'RETURN_REJECTED': return { subject: 'Atualização da devolução | DialHarbor', message: 'Sua solicitação de devolução foi analisada. Consulte a resposta da equipe em Meus pedidos.' };
    default: return null;
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

@Injectable()
export class OrderEmailService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(OrderEmailService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const key = this.config.get<string>('RESEND_API_KEY')?.trim();
    const from = this.config.get<string>('EMAIL_FROM')?.trim();
    const start = this.config.get<string>('EMAIL_NOTIFICATIONS_START_AT')?.trim();
    if (!key || !from || !start || Number.isNaN(Date.parse(start))) {
      this.log.log('E-mails de pedidos desativados: configure RESEND_API_KEY, EMAIL_FROM e EMAIL_NOTIFICATIONS_START_AT');
      return;
    }
    this.timer = setInterval(() => void this.process(), 60_000);
    this.timer.unref();
    void this.process();
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async process() {
    if (this.running) return;
    const key = this.config.get<string>('RESEND_API_KEY')?.trim();
    const from = this.config.get<string>('EMAIL_FROM')?.trim();
    const start = this.config.get<string>('EMAIL_NOTIFICATIONS_START_AT')?.trim();
    if (!key || !from || !start || Number.isNaN(Date.parse(start))) return;
    this.running = true;
    try {
      const now = new Date();
      const rows = await this.prisma.emailNotification.findMany({
        where: { eventAt: { gte: new Date(start) }, availableAt: { lte: now }, status: { in: ['PENDING', 'SENDING'] } },
        orderBy: { createdAt: 'asc' }, take: 20,
      });
      for (const row of rows) {
        const claimed = await this.prisma.emailNotification.updateMany({
          where: { id: row.id, status: row.status, availableAt: { lte: now } },
          data: { status: 'SENDING', attempts: { increment: 1 }, availableAt: new Date(Date.now() + 120_000) },
        });
        if (!claimed.count) continue;
        try {
          const order = await this.prisma.order.findUnique({ where: { id: row.orderId }, include: { buyer: { select: { email: true } }, seller: { select: { storeName: true } } } });
          if (!order?.buyer.email) throw new Error('Comprador sem e-mail');
          const content = orderEmailContent(row.kind, order.seller.storeName, row.trackingCode);
          if (!content) throw new Error('Tipo de aviso desconhecido');
          const link = `${(this.config.get<string>('APP_PUBLIC_URL') || 'https://marketplace-relogios12.vercel.app').replace(/\/$/, '')}/pedidos`;
          const response = await fetch('https://api.resend.com/emails', {
            method: 'POST', signal: AbortSignal.timeout(15_000),
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': row.id },
            body: JSON.stringify({ from, to: [order.buyer.email], subject: content.subject,
              text: `Olá!\n\n${content.message}\n\nAcompanhe: ${link}\n\nEquipe DialHarbor`,
              html: `<p>Olá!</p><p>${escapeHtml(content.message)}</p><p><a href="${escapeHtml(link)}">Acompanhar meus pedidos</a></p><p>Equipe DialHarbor</p>` }),
          });
          if (!response.ok) throw new Error(`Resend HTTP ${response.status}`);
          const sent = await response.json() as { id?: string };
          await this.prisma.emailNotification.update({ where: { id: row.id }, data: { status: 'SENT', sentAt: new Date(), providerMessageId: sent.id || null, lastError: null } });
        } catch (error) {
          const attempts = row.attempts + 1;
          const reason = error instanceof Error ? error.message.slice(0, 200) : 'Falha no envio';
          await this.prisma.emailNotification.update({ where: { id: row.id }, data: { status: attempts >= 8 ? 'FAILED' : 'PENDING', availableAt: new Date(Date.now() + Math.min(60, 2 ** attempts) * 60_000), lastError: reason } });
          this.log.warn(`Aviso ${row.id} falhou: ${reason}`);
        }
      }
    } catch (error) {
      this.log.error(error instanceof Error ? error.message : 'Falha ao processar avisos');
    } finally { this.running = false; }
  }
}
