import { StatementReconciliationService } from './statement-reconciliation.service';

const row = (id: string, totalCents: number, payoutCents = 0) => ({
  orderId: id, storeName: 'Loja', totalCents, paymentSessionId: 'session', paymentAmountCents: 1000,
  paymentCreatedAt: new Date('2026-01-01'), asaasPaymentId: 'pay_1', payout: payoutCents ? { amountCents: payoutCents } : null,
  returnStatus: null as string | null, refundAmountCents: null as number | null,
});
const config = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'sandbox' };

describe('StatementReconciliationService', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('confere permissão do extrato sem precisar de pedido pago', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
    const service = new StatementReconciliationService({} as never, config as never);
    await expect(service.accessStatus()).resolves.toMatchObject({ accessible: true, environment: 'sandbox' });
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/financialTransactions?limit=1&offset=0'), expect.any(Object));
  });

  it('distribui recebimento e tarifa por pedido, desconta o repasse e ignora outra cobrança', async () => {
    const finance = { adminList: jest.fn().mockResolvedValue([row('a', 600, 480), row('b', 400)]) };
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ hasMore: false, data: [
      { id: '1', paymentId: 'pay_1', type: 'PAYMENT_RECEIVED', value: 10 },
      { id: '2', paymentId: 'pay_1', type: 'PAYMENT_FEE', value: -0.5 },
      { id: '3', paymentId: 'other', type: 'PAYMENT_RECEIVED', value: 20 },
    ] }) });
    const report = await new StatementReconciliationService(finance as never, config as never).adminReport();
    expect(report.summary).toEqual({ receivedCents: 1000, feeCents: 50, payoutCents: 480, resultCents: 470, complete: true });
    expect(report.orders.map(({ receivedCents, feeCents, resultCents }) => [receivedCents, feeCents, resultCents])).toEqual([[600, 30, 90], [400, 20, 380]]);
  });

  it('pagina e sinaliza lançamento desconhecido sem fabricar conciliação completa', async () => {
    const finance = { adminList: jest.fn().mockResolvedValue([row('a', 1000)]) };
    global.fetch = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ hasMore: true, data: [{ id: '1', paymentId: 'pay_1', type: 'PAYMENT_RECEIVED', value: 10 }] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ hasMore: false, data: [{ id: '2', paymentId: 'pay_1', type: 'NEW_TYPE', value: -1 }] }) });
    const report = await new StatementReconciliationService(finance as never, config as never).adminReport();
    expect(report.summary.complete).toBe(false);
    expect(report.orders[0].issue).toContain('NEW_TYPE');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('atribui estorno parcial apenas ao pedido devolvido da cobrança compartilhada', async () => {
    const first = { ...row('a', 600), returnStatus: 'REFUNDED', refundAmountCents: 600 };
    const finance = { adminList: jest.fn().mockResolvedValue([first, row('b', 400)]) };
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ hasMore: false, data: [
      { id: '1', paymentId: 'pay_1', type: 'PAYMENT_RECEIVED', value: 10 },
      { id: '2', paymentId: 'pay_1', type: 'PAYMENT_FEE', value: -0.5 },
      { id: '3', paymentId: 'pay_1', type: 'PAYMENT_REVERSAL', value: -6 },
    ] }) });
    const report = await new StatementReconciliationService(finance as never, config as never).adminReport();
    expect(report.summary).toMatchObject({ receivedCents: 400, feeCents: 50, resultCents: 350, complete: true });
    expect(report.orders.map(order => order.receivedCents)).toEqual([0, 400]);
  });
});
