import { ConflictException } from '@nestjs/common';
import { PostSaleService } from './post-sale.service';

const request = () => ({ id: 'return-1', status: 'APPROVED', receivedAt: new Date(), order: { totalCents: 1000, paymentSession: { id: 'session-1', asaasPaymentId: 'pay_1' } } });
const config = { get: (key: string) => key === 'ASAAS_API_KEY' ? 'test-key' : 'sandbox' };

describe('PostSaleService refund verification', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('só registra estorno quando a soma concluída no Asaas corresponde ao pedido', async () => {
    const prisma = { returnRequest: { findUnique: jest.fn().mockResolvedValue(request()), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };
    const service = new PostSaleService(prisma as never, config as never);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ hasMore: false, totalCount: 1, data: [{ status: 'PENDING', value: 10 }] }) });
    await expect(service.recordRefund('return-1', 'receipt-1')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.returnRequest.updateMany).not.toHaveBeenCalled();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ hasMore: false, totalCount: 1, data: [{ status: 'DONE', value: 10 }] }) });
    await expect(service.recordRefund('return-1', 'receipt-1')).resolves.toBeTruthy();
    expect(prisma.returnRequest.updateMany).toHaveBeenCalledWith({ where: { id: 'return-1', status: 'APPROVED', receivedAt: { not: null } }, data: expect.objectContaining({ status: 'REFUNDED', refundAmountCents: 1000 }) });
  });
});
