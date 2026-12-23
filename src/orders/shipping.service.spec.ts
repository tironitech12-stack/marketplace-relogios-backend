import { BadRequestException, ConflictException } from '@nestjs/common';
import { priceShipping, ShippingService } from './shipping.service';

describe('ShippingService', () => {
  const lines = [{ listing: { sellerId: 'seller', priceCents: 10000, shippingCents: 1500 }, quantity: 1 }];

  it('cota pela faixa de CEP e mantém o frete anterior quando a loja ainda não configurou faixas', () => {
    expect(priceShipping('89000000', lines, [{ cepStart: '88000000', cepEnd: '89999999', priceCents: 2500, minDays: 3, maxDays: 7 }]))
      .toMatchObject({ available: true, shippingCents: 2500, minDays: 3, maxDays: 7, mode: 'ZONE' });
    expect(priceShipping('89000000', lines, [])).toMatchObject({ available: true, shippingCents: 1500, minDays: null, mode: 'LEGACY' });
  });

  it('não oferece entrega fora da faixa configurada', () => {
    expect(priceShipping('01000000', lines, [{ cepStart: '88000000', cepEnd: '89999999', priceCents: 2500, minDays: 3, maxDays: 7 }]).available).toBe(false);
    expect(() => priceShipping('123', lines, [])).toThrow(BadRequestException);
  });

  it('rejeita faixas sobrepostas ou prazos invertidos', async () => {
    const prisma = { sellerProfile: { findUnique: jest.fn().mockResolvedValue({ id: 'seller' }) }, shippingZone: { findFirst: jest.fn().mockResolvedValue({ id: 'old' }), create: jest.fn() } };
    const service = new ShippingService(prisma as never);
    await expect(service.addZone('user', { cepStart: '88000000', cepEnd: '89999999', priceCents: 1000, minDays: 7, maxDays: 3 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.addZone('user', { cepStart: '88000000', cepEnd: '89999999', priceCents: 1000, minDays: 3, maxDays: 7 })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.shippingZone.create).not.toHaveBeenCalled();
  });
});
