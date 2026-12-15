import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createFakePrisma } from '../../test/support/fake-prisma';
import { AuthService } from './auth.service';

const SEGREDO = 'segredo-de-teste-123456';

function setup() {
  const prisma = createFakePrisma();
  const jwt = new JwtService({
    secret: SEGREDO,
    signOptions: { expiresIn: '1d' },
  });
  const service = new AuthService(prisma as never, jwt);
  return { prisma, jwt, service };
}

const cliente = {
  name: 'Ana',
  email: 'Ana@Exemplo.com',
  password: 'senha-forte-1',
  role: 'CUSTOMER' as const,
};

describe('AuthService', () => {
  it('guarda o e-mail em minúsculas', async () => {
    const { prisma, service } = setup();
    await service.register(cliente);
    expect(prisma.users[0].email).toBe('ana@exemplo.com');
  });

  it('guarda a senha como hash bcrypt, nunca em texto puro', async () => {
    const { prisma, service } = setup();
    await service.register(cliente);
    expect(prisma.users[0].passwordHash).not.toBe(cliente.password);
    expect(
      await bcrypt.compare(cliente.password, prisma.users[0].passwordHash),
    ).toBe(true);
  });

  it('recusa e-mail repetido mesmo com outra caixa', async () => {
    const { service } = setup();
    await service.register(cliente);
    await expect(
      service.register({ ...cliente, email: 'ANA@exemplo.COM' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('nunca devolve o hash da senha', async () => {
    const { service } = setup();
    const res = await service.register(cliente);
    expect(JSON.stringify(res)).not.toContain('passwordHash');
    expect(res.user).toEqual({
      id: expect.any(String),
      name: 'Ana',
      email: 'ana@exemplo.com',
      role: 'CUSTOMER',
    });
  });

  it('cadastro de vendedor cria o perfil da loja com status PENDING', async () => {
    const { prisma, service } = setup();
    await service.register({
      name: 'Loja',
      email: 'loja@exemplo.com',
      password: 'senha-forte-1',
      role: 'SELLER',
      seller: {
        storeName: 'Tempo & Cia',
        document: '12345678901',
        description: 'Relógios',
      },
    });
    expect(prisma.profiles).toHaveLength(1);
    expect(prisma.profiles[0]).toMatchObject({
      storeName: 'Tempo & Cia',
      status: 'PENDING',
    });
  });

  it('cadastro de vendedor sem dados da loja é recusado', async () => {
    const { service } = setup();
    await expect(
      service.register({
        name: 'Loja',
        email: 'l@e.com',
        password: 'senha-forte-1',
        role: 'SELLER',
      }),
    ).rejects.toThrow();
  });

  it('login devolve token com sub e role', async () => {
    const { jwt, service } = setup();
    await service.register(cliente);
    const res = await service.login({
      email: 'ANA@exemplo.com',
      password: cliente.password,
    });
    const payload = await jwt.verifyAsync(res.accessToken);
    expect(payload).toMatchObject({ sub: res.user.id, role: 'CUSTOMER' });
  });

  it('login com senha errada é não autorizado', async () => {
    const { service } = setup();
    await service.register(cliente);
    await expect(
      service.login({ email: cliente.email, password: 'errada-123' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('login com e-mail inexistente é não autorizado', async () => {
    const { service } = setup();
    await expect(
      service.login({ email: 'x@y.com', password: 'qualquer-123' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
