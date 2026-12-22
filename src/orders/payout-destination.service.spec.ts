import { BadRequestException, ConflictException } from '@nestjs/common';
import { PayoutDestinationService } from './payout-destination.service';

const seller = { id: 'seller', document: '12345678901', storeName: 'Demo' };
const pix = { kind: 'PIX' as const, holderName: 'Loja Demo', holderDocument: '12345678901', pixKeyType: 'CPF', pixKey: '12345678901' };

describe('PayoutDestinationService', () => {
  it('salva destino Pix e exige nova conferência após alteração', async () => {
    const upsert = jest.fn().mockResolvedValue({ status: 'PENDING', version: 2 });
    const service = new PayoutDestinationService({ sellerProfile: { findUnique: jest.fn().mockResolvedValue(seller) }, payoutDestination: { upsert } } as never);
    await service.save('user', pix);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ status: 'PENDING', version: { increment: 1 }, reviewedById: null }) }));
  });

  it('recusa destino de terceiro', async () => {
    const service = new PayoutDestinationService({ sellerProfile: { findUnique: jest.fn().mockResolvedValue(seller) } } as never);
    await expect(service.save('user', { ...pix, holderDocument: '22222222222', pixKey: '22222222222' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('recusa revisão antiga quando o vendedor muda os dados', async () => {
    const service = new PayoutDestinationService({ payoutDestination: { findUnique: jest.fn().mockResolvedValue({ id: 'dest', version: 2, status: 'PENDING', seller }) } } as never);
    await expect(service.decision('admin', 'dest', true, { expectedVersion: 1 })).rejects.toBeInstanceOf(ConflictException);
  });
});
