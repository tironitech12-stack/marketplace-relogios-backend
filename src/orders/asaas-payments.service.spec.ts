import { BadGatewayException, BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AsaasPaymentsService, isSafeCheckoutUrl } from './asaas-payments.service';

describe('AsaasPaymentsService', () => {
  it('aceita os links legítimos de checkout e rejeita outro ID ou domínio', () => {
    const id = 'c7c3d3dc-dd2e-4895-b9a6-31ed182a5ffa';
    expect(isSafeCheckoutUrl(`https://asaas.com/checkoutSession/show?id=${id}`, id)).toBe(true);
    expect(isSafeCheckoutUrl(`https://sandbox.asaas.com/000/checkoutSession/show/${id}`, id)).toBe(true);
    expect(isSafeCheckoutUrl(`https://sandbox.asaas.com/000/checkoutSession/show/other`, id)).toBe(false);
    expect(isSafeCheckoutUrl(`https://sandbox.asaas.com.evil.test/000/checkoutSession/show/${id}`, id)).toBe(false);
  });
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

  it('libera tentativa sem pedido nem cobrança imediatamente', async () => {
    const prisma = {
      paymentSession: { findUnique: jest.fn().mockResolvedValue({ id: 'session', status: 'REVIEW', amountCents: 0, asaasPaymentId: null, asaasCheckoutId: null }), updateMany: jest.fn() },
      order: { count: jest.fn().mockResolvedValue(0) },
    };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, {} as never);
    await expect(payments.checkout('buyer', { requestKey: 'key' } as never))
      .rejects.toMatchObject({ response: { code: 'CHECKOUT_RETRY' } });
    expect(prisma.paymentSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'CANCELLED' } }));
  });

  it('mostra o Pix anterior antes de criar outra tentativa de cartão', async () => {
    const prisma = { paymentSession: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue({ id: 'pix-session' }), create: jest.fn(),
    } };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, {} as never);
    await expect(payments.checkout('buyer', { requestKey: 'key', method: 'CREDIT_CARD' } as never))
      .rejects.toMatchObject({ response: { code: 'ACTIVE_PIX', paymentSessionId: 'pix-session' } });
    expect(prisma.paymentSession.create).not.toHaveBeenCalled();
  });

  it('recusa valores abaixo do mínimo antes de criar sessão ou pedido', async () => {
    const prisma = {
      paymentSession: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
      cartItem: { findMany: jest.fn().mockResolvedValue([{ quantity: 1, listing: { priceCents: 100, shippingCents: 0 } }]) },
      shippingZone: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const orders = { checkout: jest.fn() };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, orders as never);
    await expect(payments.checkout('buyer', { requestKey: 'key', method: 'PIX', zipCode: '89000000' } as never))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.paymentSession.create).not.toHaveBeenCalled();
    expect(orders.checkout).not.toHaveBeenCalled();
  });

  it('cria checkout hospedado exclusivo para cartão', async () => {
    const prisma = {
      paymentSession: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'session' }),
        update: jest.fn(), updateMany: jest.fn(),
      },
      cartItem: { findMany: jest.fn().mockResolvedValue([{ quantity: 1, listing: { priceCents: 1000, shippingCents: 0 } }]) },
      shippingZone: { findMany: jest.fn().mockResolvedValue([]) },
      user: { findUniqueOrThrow: jest.fn().mockResolvedValue({ name: 'Buyer', email: 'buyer@example.com' }) },
    };
    const orders = { checkout: jest.fn().mockResolvedValue({ orders: [{ totalCents: 1000 }] }) };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, orders as never);
    const originalFetch = global.fetch;
    global.fetch = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'cus_123' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'c7b1c696-b27b-4d3d-80b9-d1c018e387f8' }) });
    try {
      const result = await payments.checkout('buyer', { requestKey: 'key', method: 'CREDIT_CARD', street: 'Rua das Flores', streetNumber: '123', district: 'Centro', zipCode: '89000000' } as never);
      expect(result.invoiceUrl).toContain('/checkoutSession/show?id=');
      expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)).toMatchObject({ address: 'Rua das Flores', addressNumber: '123', province: 'Centro', postalCode: '89000000' });
      const [url, options] = (global.fetch as jest.Mock).mock.calls[1];
      expect(url).toBe('https://api.asaas.com/v3/checkouts');
      expect(JSON.parse(options.body)).toMatchObject({ billingTypes: ['CREDIT_CARD'], chargeTypes: ['DETACHED'], externalReference: 'session' });
      expect(prisma.paymentSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ asaasCheckoutId: 'c7b1c696-b27b-4d3d-80b9-d1c018e387f8', status: 'READY' }) }));
    } finally { global.fetch = originalFetch; }
  });

  it('confirma pedido de cartão somente após conciliar pagamento do checkout', async () => {
    const checkoutId = 'c7b1c696-b27b-4d3d-80b9-d1c018e387f8';
    const session = { id: 'session', method: 'CREDIT_CARD', amountCents: 1000, status: 'READY', orders: [{ id: 'order', status: 'PENDING_PAYMENT' }] };
    const tx = { paymentSession: { findUniqueOrThrow: jest.fn().mockResolvedValue(session), update: jest.fn() }, order: { update: jest.fn() } };
    const prisma = { paymentSession: { findUnique: jest.fn().mockResolvedValue(session) }, $transaction: async (fn: (tx: unknown) => Promise<void>) => fn(tx) };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, {} as never);
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ id: 'pay_123', checkoutSession: checkoutId, billingType: 'CREDIT_CARD', value: 10, status: 'CONFIRMED' }] }) });
    try {
      await payments.webhook('test-token', { id: 'evt', event: 'CHECKOUT_PAID', checkout: { id: checkoutId } });
      expect(tx.order.update).toHaveBeenCalledWith({ where: { id: 'order' }, data: expect.objectContaining({ status: 'PAID' }) });
      expect(tx.paymentSession.update).toHaveBeenCalledWith({ where: { id: 'session' }, data: { status: 'PAID', asaasPaymentId: 'pay_123' } });
    } finally { global.fetch = originalFetch; }
  });

  it('libera o pedido quando o Asaas rejeita definitivamente o checkout de cartão', async () => {
    const prisma = {
      paymentSession: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'session' }), update: jest.fn(), updateMany: jest.fn() },
      order: { count: jest.fn().mockResolvedValue(1) },
      cartItem: { findMany: jest.fn().mockResolvedValue([{ quantity: 1, listing: { priceCents: 1000, shippingCents: 0 } }]) },
      shippingZone: { findMany: jest.fn().mockResolvedValue([]) },
      user: { findUniqueOrThrow: jest.fn().mockResolvedValue({ name: 'Buyer', email: 'buyer@example.com' }) },
    };
    const orders = { checkout: jest.fn().mockResolvedValue({ orders: [{ totalCents: 1000 }] }), cancelPaymentSessionOrders: jest.fn() };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, orders as never);
    const originalFetch = global.fetch;
    global.fetch = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'cus_123' }) })
      .mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ errors: [{ description: 'Endereço obrigatório' }] }) });
    try {
      await expect(payments.checkout('buyer', { requestKey: 'key', method: 'CREDIT_CARD', zipCode: '89000000' } as never))
        .rejects.toThrow('Endereço obrigatório');
      expect(orders.cancelPaymentSessionOrders).toHaveBeenCalledWith('session', 'Checkout de cartão recusado pelo Asaas');
      expect(prisma.paymentSession.updateMany).toHaveBeenCalledWith({ where: { id: 'session', status: 'CREATING', asaasCheckoutId: null }, data: { status: 'CANCELLED' } });
    } finally { global.fetch = originalFetch; }
  });

  it('concilia fatura Pix paga por cartão no Asaas sem perder o pedido', async () => {
    const session = { id: 'session', method: 'PIX', asaasPaymentId: 'pay_123', amountCents: 1000, status: 'READY', orders: [{ id: 'order', status: 'PENDING_PAYMENT' }] };
    const tx = { paymentSession: { findUniqueOrThrow: jest.fn().mockResolvedValue(session), update: jest.fn() }, order: { update: jest.fn() } };
    const prisma = { paymentSession: { findUnique: jest.fn().mockResolvedValue(session) }, $transaction: async (fn: (tx: unknown) => Promise<void>) => fn(tx) };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, {} as never);
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'pay_123', externalReference: 'session', billingType: 'CREDIT_CARD', value: 10, status: 'CONFIRMED' }) });
    try {
      await payments.webhook('test-token', { id: 'evt', event: 'PAYMENT_CONFIRMED', payment: { id: 'pay_123' } });
      expect(tx.order.update).toHaveBeenCalledWith({ where: { id: 'order' }, data: expect.objectContaining({ status: 'PAID' }) });
    } finally { global.fetch = originalFetch; }
  });

  it('não rebaixa sessão paga quando recebe evento atrasado de vencimento', async () => {
    const session = { id: 'session', method: 'PIX', asaasPaymentId: 'pay_123', amountCents: 1000, status: 'PAID', orders: [{ id: 'order', status: 'PAID' }] };
    const prisma = { paymentSession: { findUnique: jest.fn().mockResolvedValue(session), updateMany: jest.fn() } };
    const orders = { cancelPaymentSessionOrders: jest.fn() };
    const configured = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'test-token' };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, orders as never);
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'pay_123', externalReference: 'session', billingType: 'PIX', value: 10, status: 'OVERDUE' }) });
    try {
      await expect(payments.webhook('test-token', { id: 'evt_late', event: 'PAYMENT_OVERDUE', payment: { id: 'pay_123' } })).resolves.toEqual({ received: true });
      expect(orders.cancelPaymentSessionOrders).not.toHaveBeenCalled();
      expect(prisma.paymentSession.updateMany).not.toHaveBeenCalled();
    } finally { global.fetch = originalFetch; }
  });

  it('consulta a API do sandbox quando ambiente de homologação está ativo', async () => {
    const session = { id: 'session', buyerId: 'buyer', method: 'PIX', asaasPaymentId: 'pay_123', status: 'READY', amountCents: 1000 };
    const prisma = { paymentSession: { findFirst: jest.fn().mockResolvedValue(session) } };
    const configured = { get: (key: string) => ({ ASAAS_API_KEY: '$aact_hmlg_test', ASAAS_ENVIRONMENT: 'sandbox' })[key as 'ASAAS_API_KEY' | 'ASAAS_ENVIRONMENT'] };
    const payments = new AsaasPaymentsService(prisma as never, configured as never, {} as never);
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ encodedImage: 'AAAA', payload: 'pix-test' }) });
    try {
      await payments.pixCode('buyer', 'session');
      expect(global.fetch).toHaveBeenCalledWith('https://api-sandbox.asaas.com/v3/payments/pay_123/pixQrCode', expect.any(Object));
    } finally { global.fetch = originalFetch; }
  });
});
