import { ConflictException, NotFoundException } from '@nestjs/common';
import { PostSaleService } from './post-sale.service';

describe('PostSaleService', () => {
  const order = { id: 'order', buyerId: 'buyer', sellerId: 'seller', status: 'DELIVERED', deliveredAt: new Date() };
  function setup() {
    const prisma = {
      order: { findFirst: jest.fn().mockResolvedValue(order) },
      returnRequest: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'return' }), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      sellerReview: { create: jest.fn().mockResolvedValue({ id: 'review' }) },
    };
    return { prisma, service: new PostSaleService(prisma as never) };
  }

  it('só o comprador pode solicitar devolução', async () => {
    const { prisma, service } = setup();
    prisma.order.findFirst.mockResolvedValueOnce(null);
    await expect(service.requestReturn('other', 'order', { reason: 'WITHDRAWAL' })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.returnRequest.create).not.toHaveBeenCalled();
  });

  it('aceita arrependimento dentro de sete dias e recusa após o prazo', async () => {
    const { prisma, service } = setup();
    await service.requestReturn('buyer', 'order', { reason: 'WITHDRAWAL' });
    expect(prisma.returnRequest.create).toHaveBeenCalled();
    prisma.order.findFirst.mockResolvedValueOnce({ ...order, deliveredAt: new Date(Date.now() - 8 * 86_400_000) });
    await expect(service.requestReturn('buyer', 'order', { reason: 'WITHDRAWAL' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('só permite avaliar após entrega e bloqueia pedido em devolução', async () => {
    const { prisma, service } = setup();
    prisma.order.findFirst.mockResolvedValueOnce({ ...order, status: 'SHIPPED' });
    await expect(service.reviewSeller('buyer', 'order', { rating: 5 })).rejects.toBeInstanceOf(ConflictException);
    prisma.returnRequest.findUnique.mockResolvedValueOnce({ id: 'return' } as never);
    await expect(service.reviewSeller('buyer', 'order', { rating: 5 })).rejects.toBeInstanceOf(ConflictException);
    await service.reviewSeller('buyer', 'order', { rating: 5 });
    expect(prisma.sellerReview.create).toHaveBeenCalledWith({ data: expect.objectContaining({ buyerId: 'buyer', sellerId: 'seller', orderId: 'order', rating: 5 }) });
  });

  it('não permite recusar arrependimento dentro do prazo', async () => {
    const { prisma, service } = setup();
    prisma.returnRequest.findUnique.mockResolvedValueOnce({ id: 'return', status: 'REQUESTED', reason: 'WITHDRAWAL', requestedAt: new Date(), order } as never);
    await expect(service.decideReturn('return', false, 'recusado')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.returnRequest.updateMany).not.toHaveBeenCalled();
  });

  it('registra estorno somente após aprovação e com referência', async () => {
    const { prisma, service } = setup();
    prisma.returnRequest.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.recordRefund('return', 'pay_1234')).rejects.toBeInstanceOf(ConflictException);
    await service.recordRefund('return', 'pay_1234');
    expect(prisma.returnRequest.updateMany).toHaveBeenLastCalledWith({ where: { id: 'return', status: 'APPROVED' }, data: expect.objectContaining({ status: 'REFUNDED', refundReference: 'pay_1234' }) });
  });
});
