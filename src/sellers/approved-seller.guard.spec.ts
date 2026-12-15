import { ForbiddenException } from '@nestjs/common';
import { createFakePrisma } from '../../test/support/fake-prisma';
import { ApprovedSellerGuard } from './approved-seller.guard';

const contexto = (userId: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ user: { id: userId, role: 'SELLER' } }),
    }),
  }) as never;

function setup(status?: string) {
  const prisma = createFakePrisma();
  if (status) prisma.profiles.push({ id: 'p1', userId: 'u1', status });
  return new ApprovedSellerGuard(prisma as never);
}

describe('ApprovedSellerGuard', () => {
  it('libera vendedor APPROVED', async () => {
    await expect(setup('APPROVED').canActivate(contexto('u1'))).resolves.toBe(
      true,
    );
  });

  it.each(['PENDING', 'REJECTED'])(
    'bloqueia vendedor %s com 403',
    async (status) => {
      await expect(
        setup(status).canActivate(contexto('u1')),
      ).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it('bloqueia usuário sem loja com 403', async () => {
    await expect(setup().canActivate(contexto('u1'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
