import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { createFakePrisma } from '../../test/support/fake-prisma';
import { AdminSellersService } from './admin-sellers.service';

function setup() {
  const prisma = createFakePrisma();
  prisma.users.push(
    { id: 'u1', name: 'Loja Um', email: 'um@e.com' },
    { id: 'u2', name: 'Loja Dois', email: 'dois@e.com' },
    { id: 'u3', name: 'Loja Três', email: 'tres@e.com' },
  );
  const base = {
    description: 'Relógios',
    document: '12345678901',
    rejectionReason: null,
    reviewedAt: null,
  };
  prisma.profiles.push(
    { ...base, id: 'p1', userId: 'u1', storeName: 'Um', status: 'PENDING' },
    { ...base, id: 'p2', userId: 'u2', storeName: 'Dois', status: 'APPROVED' },
    {
      ...base,
      id: 'p3',
      userId: 'u3',
      storeName: 'Três',
      status: 'REJECTED',
      rejectionReason: 'Fora do nicho',
    },
  );
  return { prisma, service: new AdminSellersService(prisma as never) };
}

describe('AdminSellersService', () => {
  it('lista só PENDING por padrão, com os dados do usuário', async () => {
    const { service } = setup();
    const lista = await service.list();
    expect(lista.map((s) => s.id)).toEqual(['p1']);
    expect(lista[0].user).toEqual({
      id: 'u1',
      name: 'Loja Um',
      email: 'um@e.com',
    });
  });

  it('filtra a lista por status', async () => {
    const { service } = setup();
    expect((await service.list('APPROVED')).map((s) => s.id)).toEqual(['p2']);
    expect((await service.list('REJECTED')).map((s) => s.id)).toEqual(['p3']);
  });

  it('aprova um vendedor PENDING e registra a data da revisão', async () => {
    const { prisma, service } = setup();
    await service.approve('p1');
    expect(prisma.profiles[0]).toMatchObject({
      status: 'APPROVED',
      rejectionReason: null,
    });
    expect(prisma.profiles[0].reviewedAt).toBeInstanceOf(Date);
  });

  it('aprovar um vendedor já aprovado dá 409', async () => {
    const { service } = setup();
    await expect(service.approve('p2')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('reaprovar um vendedor REJECTED volta a APPROVED e limpa o motivo', async () => {
    const { prisma, service } = setup();
    await service.approve('p3');
    expect(prisma.profiles[2]).toMatchObject({
      status: 'APPROVED',
      rejectionReason: null,
    });
  });

  it('suspende uma loja ativa e permite reativá-la', async () => {
    const { prisma, service } = setup();
    await service.suspend('p2', 'Problema no cadastro');
    expect(prisma.profiles[1]).toMatchObject({ status: 'SUSPENDED', rejectionReason: 'Problema no cadastro' });
    await service.reinstate('p2');
    expect(prisma.profiles[1]).toMatchObject({ status: 'APPROVED', rejectionReason: null });
  });

  it('não suspende loja pendente ou sem motivo', async () => {
    const { service } = setup();
    await expect(service.suspend('p1', 'Motivo')).rejects.toBeInstanceOf(ConflictException);
    await expect(service.suspend('p2', ' ')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejeita guardando o motivo sem espaços nas pontas', async () => {
    const { prisma, service } = setup();
    await service.reject('p1', '  Vende roupas  ');
    expect(prisma.profiles[0]).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'Vende roupas',
    });
  });

  it.each(['', '   '])(
    'rejeitar com motivo vazio (%j) dá 400',
    async (motivo) => {
      const { prisma, service } = setup();
      await expect(service.reject('p1', motivo)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.profiles[0].status).toBe('PENDING');
    },
  );

  it('rejeitar um vendedor já rejeitado dá 409', async () => {
    const { service } = setup();
    await expect(service.reject('p3', 'outro motivo')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('id inexistente dá 404 ao aprovar e ao rejeitar', async () => {
    const { service } = setup();
    await expect(service.approve('nada')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.reject('nada', 'motivo')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
