import { BadGatewayException, BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AsaasPaymentsService } from './asaas-payments.service';

describe('AsaasPaymentsService', () => {
  const config = { get: (key: string) => ({ ASAAS_API_KEY: '', ASAAS_WEBHOOK_TOKEN: '' })[key as 'ASAAS_API_KEY'] };
  const service = new AsaasPaymentsService({} as never, config as never, {} as never);

  it('não libera checkout sem chave e token', async () => {
    expect(service.capabilities().enabled).toBe(false);
    await expect(service.checkout('buyer', {} as never)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejeita webhook sem token configurado', async () => {
    await expect(service.webhook('qualquer', { id: 'evt', event: 'PAYMENT_RECEIVED', payment: { id: 'pay' } }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('só entrega o Pix ao dono de uma cobrança Pix pronta', async () => {
    const prisma = { paymentSession: { findFirst: jest.fn().mockResolvedValue(null) } };
    const payments = new AsaasPaymentsService(prisma as never, config as never, {} as never);
    await expect(payments.pixCode('other', 'session')).rejects.toBeInstanceOf(NotFoundException);
    prisma.paymentSession.findFirst.mockResolvedValueOnce({ method: 'CREDIT_CARD', status: 'READY', asaasPaymentId: 'pay_123' });
    await expect(payments.pixCode('buyer', 'session')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.paymentSession.findFirst).toHaveBeenCalledWith({ where: { id: 'session', buyerId: 'buyer' } });
  });

  it('não cancela cobrança Pix de outro comprador', async () => {
    const prisma = { paymentSession: { findFirst: jest.fn().mockResolvedValue(null) } };
    const payments = new AsaasPaymentsService(prisma as never, config as never, {} as never);
    await expect(payments.cancelPix('other', 'session')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.paymentSession.findFirst).toHaveBeenCalledWith({ where: { id: 'session', buyerId: 'other' } });
  });

  it('não cancela uma cobrança já marcada como paga', async () => {
    const prisma = { paymentSession: { findFirst: jest.fn().mockResolvedValue({ id: 'session', method: 'PIX', status: 'PAID', asaasPaymentId: 'pay_123' }) } };
    const payments = new AsaasPaymentsService(prisma as never, config as never, {} as never);
    await expect(payments.cancelPix('buyer', 'session')).rejects.toBeInstanceOf(ConflictException);
  });

  it('remove no Asaas antes de liberar estoque e marca a sessão cancelada', async () => {
    const session = { id: 'session', buyerId: 'buyer', method: 'PIX', status: 'READY', asaasPaymentId: 'pay_123', amountCents: 100 };
    const prisma = { paymentSession: { findFirst: jest.fn().mockResolvedValue(session), updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };
    const orders = { cancelPaymentSessionOrders: jest.fn().mockResolvedValue(undefined) };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, orders as never);
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'pay_123', externalReference: 'session', billingType: 'PIX', value: 1, status: 'PENDING' }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ deleted: true }) });
    try {
      await expect(payments.cancelPix('buyer', 'session')).resolves.toEqual({ cancelled: true });
      expect((global.fetch as jest.Mock).mock.calls[1][1].method).toBe('DELETE');
      expect(orders.cancelPaymentSessionOrders).toHaveBeenCalledWith('session', 'Cobrança Pix cancelada pelo comprador');
      expect(prisma.paymentSession.updateMany).toHaveBeenCalledWith({ where: { id: 'session', status: 'READY' }, data: { status: 'CANCELLED' } });
    } finally { global.fetch = originalFetch; }
  });

  it('mostra em qual etapa o Asaas recusou a operação e a descrição de validação', async () => {
    const prisma = { paymentSession: { findFirst: jest.fn().mockResolvedValue({ id: 'session', method: 'PIX', status: 'READY', asaasPaymentId: 'pay_123', amountCents: 100 }) } };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, {} as never);
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ errors: [{ description: 'Cobrança não pode ser excluída' }] }) });
    try {
      await expect(payments.cancelPix('buyer', 'session')).rejects.toThrow('Asaas recusou consulta da cobrança: Cobrança não pode ser excluída');
      await expect(payments.cancelPix('buyer', 'session')).rejects.toBeInstanceOf(BadGatewayException);
    } finally { global.fetch = originalFetch; }
  });

  it('libera uma tentativa antiga apenas após confirmar que não existe cobrança no Asaas', async () => {
    const prisma = { paymentSession: {
      findUnique: jest.fn().mockResolvedValue({ id: 'session', status: 'REVIEW', asaasPaymentId: null, createdAt: new Date(Date.now() - 180_000) }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    } };
    const orders = { cancelPaymentSessionOrders: jest.fn().mockResolvedValue(undefined) };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, orders as never);
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [], totalCount: 0 }) });
    try {
      await expect(payments.checkout('buyer', { requestKey: 'key' } as never)).rejects.toMatchObject({ response: { code: 'CHECKOUT_RETRY' } });
      expect(orders.cancelPaymentSessionOrders).toHaveBeenCalledWith('session', 'Cobrança não criada no Asaas');
      expect(prisma.paymentSession.updateMany).toHaveBeenCalledWith({ where: { id: 'session', status: 'REVIEW', asaasPaymentId: null }, data: { status: 'CANCELLED' } });
    } finally { global.fetch = originalFetch; }
  });

  it('recusa valores abaixo do mínimo antes de criar sessão ou pedido', async () => {
    const prisma = {
      paymentSession: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      cartItem: { findMany: jest.fn().mockResolvedValue([{ quantity: 1, listing: { priceCents: 100, shippingCents: 0 } }]) },
    };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const orders = { checkout: jest.fn() };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, orders as never);
    await expect(payments.checkout('buyer', { requestKey: 'key', method: 'PIX' } as never))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.paymentSession.create).not.toHaveBeenCalled();
    expect(orders.checkout).not.toHaveBeenCalled();
  });
});
