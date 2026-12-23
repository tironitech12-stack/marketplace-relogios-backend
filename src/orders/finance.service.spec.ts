import { ConflictException } from '@nestjs/common';
import { FinanceService } from './finance.service';

const order = () => ({
  id: 'order', sellerId: 'seller', seller: { storeName: 'Loja Demo', payoutDestination: { id: 'destination', version: 1, kind: 'PIX', status: 'VERIFIED', holderName: 'Loja Demo', holderDocument: '12345678901', pixKeyType: 'CPF', pixKey: '12345678901', bankCode: null, agency: null, account: null, accountDigit: null, accountType: null } }, status: 'DELIVERED',
  totalCents: 102000, commissionCents: 12000, sellerNetCents: 90000,
  deliveredAt: new Date('2026-12-01'), payoutReleaseAt: new Date('2026-12-08'),
  returnRequest: null, deliveryIssue: null, payout: null,
  paymentSession: { id: 'session', status: 'PAID', amountCents: 102000, asaasPaymentId: 'pay_123', asaasCheckoutId: null },
});
const payment = () => ({ id: 'pay_123', externalReference: 'session', value: 1020, billingType: 'PIX', status: 'RECEIVED' });
const config = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'production' };

describe('FinanceService', () => {
  let originalFetch: typeof fetch;
  beforeEach(() => { originalFetch = global.fetch; });
  afterEach(() => { global.fetch = originalFetch; });

  it('só libera repasse após recebimento no Asaas, prazo e ausência de devolução', async () => {
    const row = order();
    const prisma = { order: { findUnique: jest.fn().mockResolvedValue(row) } };
    const service = new FinanceService(prisma as never, config as never);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => payment() });
    expect((await service.reconcile('order')).eligible).toBe(true);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ...payment(), status: 'CONFIRMED' }) });
    expect((await service.reconcile('order')).eligible).toBe(false);
    row.returnRequest = { status: 'REQUESTED' } as never;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => payment() });
    expect((await service.reconcile('order')).eligible).toBe(false);
    row.returnRequest = null;
    row.deliveryIssue = { status: 'WAITING_SELLER' } as never;
    expect((await service.reconcile('order')).payoutState).toBe('BLOCKED_DELIVERY_ISSUE');
  });

  it('recusa cobrança de outra sessão e contestação', async () => {
    const prisma = { order: { findUnique: jest.fn().mockResolvedValue(order()) } };
    const service = new FinanceService(prisma as never, config as never);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ...payment(), externalReference: 'other' }) });
    await expect(service.reconcile('order')).rejects.toBeInstanceOf(ConflictException);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ...payment(), chargeback: { status: 'REQUESTED' } }) });
    expect((await service.reconcile('order')).eligible).toBe(false);
  });

  it('registra uma vez o valor líquido do pedido com referência e admin', async () => {
    const row = order();
    const create = jest.fn().mockResolvedValue({ id: 'payout', orderId: 'order', amountCents: 90000 });
    const prisma = {
      order: { findUnique: jest.fn().mockResolvedValue(row), findUniqueOrThrow: jest.fn().mockResolvedValue(row) },
      sellerPayout: { create },
      $transaction: (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
    };
    const service = new FinanceService(prisma as never, config as never);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => payment() });
    await service.recordPayout('admin', 'order', { destinationVersion: 1, transferReference: 'transfer-001' });
    expect(create).toHaveBeenCalledWith({ data: {
      orderId: 'order', amountCents: 90000, transferReference: 'transfer-001', recordedById: 'admin', note: null,
      asaasPaymentId: 'pay_123', asaasCheckedAt: expect.any(Date),
      destinationSnapshot: expect.objectContaining({ id: 'destination', version: 1, kind: 'PIX' }), receiptUrl: null,
    } });
    row.payout = { id: 'payout' } as never;
    await expect(service.recordPayout('admin', 'order', { destinationVersion: 1, transferReference: 'transfer-002' })).rejects.toBeInstanceOf(ConflictException);
    expect(create).toHaveBeenCalledTimes(1);
  });
});
