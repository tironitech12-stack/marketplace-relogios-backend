import { NotFoundException } from '@nestjs/common';
import { createFakePrisma } from '../../test/support/fake-prisma';
import { SellersService } from './sellers.service';

describe('SellersService', () => {
  it('devolve os dados e o status da própria loja', async () => {
    const prisma = createFakePrisma();
    prisma.profiles.push({
      id: 'p1',
      userId: 'u1',
      storeName: 'Tempo & Cia',
      document: '12345678901',
      description: 'Relógios',
      status: 'REJECTED',
      rejectionReason: 'Fora do nicho',
    });
    const res = await new SellersService(prisma as never).getMine('u1');
    expect(res).toEqual({
      storeName: 'Tempo & Cia',
      document: '12345678901',
      description: 'Relógios',
      status: 'REJECTED',
      rejectionReason: 'Fora do nicho',
    });
  });

  it('usuário sem loja recebe 404', async () => {
    const prisma = createFakePrisma();
    await expect(
      new SellersService(prisma as never).getMine('nao-existe'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
