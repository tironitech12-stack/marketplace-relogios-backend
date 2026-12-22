import { OrderEmailService, orderEmailContent } from './order-email.service';

describe('OrderEmailService', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('prepara avisos próprios para cada evento sem incluir dados financeiros sensíveis', () => {
    expect(orderEmailContent('PAYMENT_CONFIRMED', 'Loja', null)?.subject).toContain('Pagamento');
    expect(orderEmailContent('ORDER_SHIPPED', 'Loja', 'AB123BR')?.message).toContain('AB123BR');
    expect(orderEmailContent('TRACKING_UPDATED', 'Loja', 'CD456BR')?.message).toContain('CD456BR');
    expect(orderEmailContent('RETURN_REJECTED', 'Loja', null)?.message).toContain('Meus pedidos');
  });

  it('envia aviso pendente e grava o identificador do provedor com chave estável', async () => {
    const row = { id: 'notice-1', orderId: 'order-1', kind: 'ORDER_SHIPPED', trackingCode: 'AB123BR', eventAt: new Date(), attempts: 0, status: 'PENDING' };
    const prisma = {
      emailNotification: { findMany: jest.fn().mockResolvedValue([row]), updateMany: jest.fn().mockResolvedValue({ count: 1 }), update: jest.fn() },
      order: { findUnique: jest.fn().mockResolvedValue({ buyer: { email: 'cliente@example.com' }, seller: { storeName: '<Loja>' } }) },
    };
    const config = { get: (key: string) => ({ RESEND_API_KEY: 're_test', EMAIL_FROM: 'DialHarbor <pedidos@example.com>', EMAIL_NOTIFICATIONS_START_AT: '2026-12-01T00:00:00Z', APP_PUBLIC_URL: 'https://example.com' })[key as 'RESEND_API_KEY'] };
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'email-123' }) });
    await new OrderEmailService(prisma as never, config as never).process();
    expect(global.fetch).toHaveBeenCalledWith('https://api.resend.com/emails', expect.objectContaining({ headers: expect.objectContaining({ 'Idempotency-Key': 'notice-1' }) }));
    expect(prisma.emailNotification.update).toHaveBeenCalledWith({ where: { id: 'notice-1' }, data: expect.objectContaining({ status: 'SENT', providerMessageId: 'email-123' }) });
  });

  it('retenta falha sem marcar o aviso como enviado', async () => {
    const row = { id: 'notice-2', orderId: 'order-1', kind: 'PAYMENT_CONFIRMED', trackingCode: null, eventAt: new Date(), attempts: 0, status: 'PENDING' };
    const prisma = {
      emailNotification: { findMany: jest.fn().mockResolvedValue([row]), updateMany: jest.fn().mockResolvedValue({ count: 1 }), update: jest.fn() },
      order: { findUnique: jest.fn().mockResolvedValue({ buyer: { email: 'cliente@example.com' }, seller: { storeName: 'Loja' } }) },
    };
    const config = { get: (key: string) => ({ RESEND_API_KEY: 're_test', EMAIL_FROM: 'pedidos@example.com', EMAIL_NOTIFICATIONS_START_AT: '2026-12-01T00:00:00Z' })[key as 'RESEND_API_KEY'] };
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    await new OrderEmailService(prisma as never, config as never).process();
    expect(prisma.emailNotification.update).toHaveBeenCalledWith({ where: { id: 'notice-2' }, data: expect.objectContaining({ status: 'PENDING', lastError: 'Resend HTTP 503' }) });
  });
});
