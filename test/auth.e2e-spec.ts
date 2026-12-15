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

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: ReturnType<typeof createFakePrisma>;
  let jwt: JwtService;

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
  });

  afterEach(async () => {
    await app.close();
  });

  const cadastro = {
    name: 'Ana',
    email: 'ana@exemplo.com',
    password: 'senha-forte-1',
    role: 'CUSTOMER',
  };
  const http = () => request(app.getHttpServer());

  it('POST /auth/register cria a conta e devolve token', async () => {
    const res = await http().post('/auth/register').send(cadastro).expect(201);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({
      email: 'ana@exemplo.com',
      role: 'CUSTOMER',
    });
  });

  it('POST /auth/register com role ADMIN é recusado com 400', async () => {
    await http()
      .post('/auth/register')
      .send({ ...cadastro, role: 'ADMIN' })
      .expect(400);
    expect(prisma.users).toHaveLength(0);
  });

  it('POST /auth/register com e-mail repetido responde 409', async () => {
    await http().post('/auth/register').send(cadastro).expect(201);
    await http()
      .post('/auth/register')
      .send({ ...cadastro, email: 'ANA@exemplo.com' })
      .expect(409);
  });

  it('GET /auth/me sem token responde 401', async () => {
    await http().get('/auth/me').expect(401);
  });

  it('GET /auth/me com token malformado responde 401', async () => {
    await http()
      .get('/auth/me')
      .set('Authorization', 'Bearer abc.def.ghi')
      .expect(401);
  });

  it('GET /auth/me com token expirado responde 401', async () => {
    const { body } = await http().post('/auth/register').send(cadastro);
    const expirado = jwt.sign(
      { sub: body.user.id, role: 'CUSTOMER' },
      { expiresIn: -10 },
    );
    await http()
      .get('/auth/me')
      .set('Authorization', `Bearer ${expirado}`)
      .expect(401);
  });

  it('GET /auth/me de usuário que não existe mais responde 401', async () => {
    const { body } = await http().post('/auth/register').send(cadastro);
    prisma.users.length = 0;
    await http()
      .get('/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(401);
  });

  it('GET /auth/me com token válido devolve o usuário sem hash de senha', async () => {
    const { body } = await http().post('/auth/register').send(cadastro);
    const res = await http()
      .get('/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);
    expect(res.body).toEqual({
      id: body.user.id,
      name: 'Ana',
      email: 'ana@exemplo.com',
      role: 'CUSTOMER',
    });
  });

  it('POST /auth/register com seller em formato de lista responde 400', async () => {
    const seller = {
      storeName: 'Tempo & Cia',
      document: '12345678901',
      description: 'Relógios',
    };
    await http()
      .post('/auth/register')
      .send({ ...cadastro, role: 'SELLER', seller: [seller] })
      .expect(400);
    expect(prisma.users).toHaveLength(0);
  });

  it('POST /auth/login bloqueia com 429 depois de 10 tentativas em um minuto', async () => {
    await http().post('/auth/register').send(cadastro).expect(201);
    for (let i = 0; i < 10; i++) {
      await http()
        .post('/auth/login')
        .send({ email: cadastro.email, password: 'errada-123' })
        .expect(401);
    }
    await http()
      .post('/auth/login')
      .send({ email: cadastro.email, password: 'errada-123' })
      .expect(429);
  });
});
