import { createFakePrisma } from '../../test/support/fake-prisma';
import { seedAdmin } from './seed-admin';

describe('seedAdmin', () => {
  it('cria um usuário ADMIN com e-mail em minúsculas e senha com hash', async () => {
    const prisma = createFakePrisma();
    await seedAdmin(prisma as never, 'Admin@Exemplo.com', 'senha-forte-1');
    expect(prisma.users).toHaveLength(1);
    expect(prisma.users[0]).toMatchObject({
      email: 'admin@exemplo.com',
      role: 'ADMIN',
    });
    expect(prisma.users[0].passwordHash).not.toBe('senha-forte-1');
  });

  it('é idempotente: rodar duas vezes não duplica nem troca a senha', async () => {
    const prisma = createFakePrisma();
    await seedAdmin(prisma as never, 'admin@exemplo.com', 'senha-forte-1');
    const hash = prisma.users[0].passwordHash;
    await seedAdmin(prisma as never, 'admin@exemplo.com', 'outra-senha-99');
    expect(prisma.users).toHaveLength(1);
    expect(prisma.users[0].passwordHash).toBe(hash);
  });

  it('falha com mensagem clara quando falta e-mail ou senha', async () => {
    const prisma = createFakePrisma();
    await expect(
      seedAdmin(prisma as never, undefined, 'senha-forte-1'),
    ).rejects.toThrow(/ADMIN_EMAIL/);
    await expect(
      seedAdmin(prisma as never, 'a@e.com', undefined),
    ).rejects.toThrow(/ADMIN_PASSWORD/);
  });

  it('recusa senha com menos de 8 caracteres', async () => {
    const prisma = createFakePrisma();
    await expect(
      seedAdmin(prisma as never, 'a@e.com', '1234567'),
    ).rejects.toThrow(/8 caracteres/);
  });
});
