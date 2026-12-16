import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createFakePrisma } from './support/fake-prisma';

process.env.DATABASE_URL = 'postgresql://u:p@localhost:5432/db';
process.env.JWT_SECRET = 'segredo-de-teste-123456';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Vendedores e aprovação do admin (e2e)', () => {
  let app: INestApplication;
  let prisma: ReturnType<typeof createFakePrisma>;
  let jwt: JwtService;

  const http = () => request(app.getHttpServer());
  const auth = (userId: string, role: string) => ({
    Authorization: `Bearer ${jwt.sign({ sub: userId, role })}`,
  });
  const loja = {
    storeName: 'Tempo & Cia',
    document: '12345678901',
    description: 'Relógios',
  };

  beforeEach(async () => {
    prisma = createFakePrisma();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    jwt = app.get(JwtService, { strict: false });
    prisma.users.push({
      id: 'admin-1',
      name: 'Admin',
      email: 'admin@e.com',
      role: 'ADMIN',
      passwordHash: 'x',
    });
  });

  afterEach(async () => {
    await app.close();
  });

  async function cadastrarVendedor(email = 'loja@exemplo.com') {
    const res = await http()
      .post('/auth/register')
      .send({
        name: 'Loja',
        email,
        password: 'senha-forte-1',
        role: 'SELLER',
        seller: loja,
      })
      .expect(201);
    const profile = prisma.profiles.find((p) => p.userId === res.body.user.id)!;
    return {
      token: res.body.accessToken as string,
      userId: res.body.user.id as string,
      profileId: profile.id as string,
    };
  }

  it('vendedor recém-cadastrado vê o status PENDING em /sellers/me', async () => {
    const { token } = await cadastrarVendedor();
    const res = await http()
      .get('/sellers/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body).toMatchObject({
      storeName: 'Tempo & Cia',
      status: 'PENDING',
      rejectionReason: null,
    });
  });

  it('cliente em /sellers/me recebe 403', async () => {
    const res = await http().post('/auth/register').send({
      name: 'Ana',
      email: 'ana@e.com',
      password: 'senha-forte-1',
      role: 'CUSTOMER',
    });
    await http()
      .get('/sellers/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(403);
  });

  it('/sellers/me sem token recebe 401', async () => {
    await http().get('/sellers/me').expect(401);
  });

  it('rotas do admin: sem token 401; vendedor e cliente 403', async () => {
    const { token, userId } = await cadastrarVendedor();
    await http().get('/admin/sellers').expect(401);
    await http()
      .get('/admin/sellers')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    await http()
      .get('/admin/sellers')
      .set(auth(userId, 'CUSTOMER'))
      .expect(403);
  });

  it('admin lista pendentes, aprova, e o vendedor passa a ver APPROVED', async () => {
    const { token, profileId } = await cadastrarVendedor();
    const admin = auth('admin-1', 'ADMIN');

    const lista = await http().get('/admin/sellers').set(admin).expect(200);
    expect(lista.body).toHaveLength(1);
    expect(lista.body[0]).toMatchObject({
      id: profileId,
      status: 'PENDING',
      user: { email: 'loja@exemplo.com' },
    });

    await http()
      .post(`/admin/sellers/${profileId}/approve`)
      .set(admin)
      .expect(201);
    const mine = await http()
      .get('/sellers/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(mine.body.status).toBe('APPROVED');
    await http()
      .post(`/admin/sellers/${profileId}/approve`)
      .set(admin)
      .expect(409);
  });

  it('admin suspende e reativa uma loja, e o vendedor vê o status atualizado', async () => {
    const { token, profileId } = await cadastrarVendedor();
    const admin = auth('admin-1', 'ADMIN');
    await http().post(`/admin/sellers/${profileId}/approve`).set(admin).expect(201);
    await http().post(`/admin/sellers/${profileId}/suspend`).set(admin).send({ reason: 'Revisão cadastral' }).expect(201);
    const mine = await http().get('/sellers/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(mine.body.status).toBe('SUSPENDED');
    expect(mine.body.rejectionReason).toBe('Revisão cadastral');
    const suspended = await http().get('/admin/sellers?status=SUSPENDED').set(admin).expect(200);
    expect(suspended.body).toHaveLength(1);
    await http().post(`/admin/sellers/${profileId}/reinstate`).set(admin).expect(201);
    const restored = await http().get('/sellers/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(restored.body.status).toBe('APPROVED');
  });

  it('admin rejeita com motivo e o vendedor vê o motivo', async () => {
    const { token, profileId } = await cadastrarVendedor();
    const admin = auth('admin-1', 'ADMIN');

    await http()
      .post(`/admin/sellers/${profileId}/reject`)
      .set(admin)
      .send({})
      .expect(400);
    await http()
      .post(`/admin/sellers/${profileId}/reject`)
      .set(admin)
      .send({ reason: '   ' })
      .expect(400);
    await http()
      .post(`/admin/sellers/${profileId}/reject`)
      .set(admin)
      .send({ reason: 'Vende roupas' })
      .expect(201);

    const mine = await http()
      .get('/sellers/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(mine.body).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'Vende roupas',
    });
  });

  it('id mal formado responde 400 e id inexistente responde 404', async () => {
    const admin = auth('admin-1', 'ADMIN');
    await http()
      .post('/admin/sellers/nao-e-uuid/approve')
      .set(admin)
      .expect(400);
    await http()
      .post('/admin/sellers/7b0f3c2e-5a0e-4d57-9d0a-0f4f1c1b2a3d/approve')
      .set(admin)
      .expect(404);
  });

  it('filtro de status inválido na listagem responde 400', async () => {
    await http()
      .get('/admin/sellers?status=QUALQUER')
      .set(auth('admin-1', 'ADMIN'))
      .expect(400);
  });
});
