import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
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
});
