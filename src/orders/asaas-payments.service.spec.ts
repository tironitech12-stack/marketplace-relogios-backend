import { ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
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
});
