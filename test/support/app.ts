/* eslint-disable @typescript-eslint/no-explicit-any */
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { createFakePrisma } from './fake-prisma';

process.env.DATABASE_URL = 'postgresql://u:p@localhost:5432/db';
process.env.JWT_SECRET = 'segredo-de-teste-123456';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  ObjectInfo,
  PhotoPurpose,
  StorageService,
} from '../../src/storage/storage.service';

/** Storage em memória: por padrão qualquer arquivo "existe" (JPEG de 1 KB), salvo exceções configuradas. */
export class FakeStorage extends StorageService {
  configured = true;
  missing = new Set<string>();
  info = new Map<string, ObjectInfo>();
  removed: string[] = [];
  copied: string[] = [];
  isConfigured() {
    return this.configured;
  }
  bucketFor(p: PhotoPurpose) {
    return p === 'PUBLIC' ? 'pub' : 'priv';
  }
  createUploadTicket(bucket: string, path: string) {
    return Promise.resolve({
      uploadUrl: `https://fake.storage/upload/${bucket}/${path}`,
      token: `tk-${path}`,
      expiresInSeconds: 7200,
    });
  }
  getObjectInfo(bucket: string, path: string) {
    const k = `${bucket}/${path}`;
    if (this.missing.has(k)) return Promise.resolve(null);
    return Promise.resolve(
      this.info.get(k) ?? { size: 1000, contentType: 'image/jpeg' },
    );
  }
  remove(bucket: string, path: string) {
    this.removed.push(`${bucket}/${path}`);
    return Promise.resolve();
  }
  copyObject(sourceBucket: string, sourcePath: string, destinationBucket: string, destinationPath: string, contentType: string) {
    this.copied.push(`${sourceBucket}/${sourcePath} -> ${destinationBucket}/${destinationPath}`);
    this.info.set(`${destinationBucket}/${destinationPath}`, { size: 1000, contentType });
    return Promise.resolve();
  }
  publicUrl(bucket: string, path: string) {
    return `https://fake.storage/public/${bucket}/${path}`;
  }
  signedReadUrl(bucket: string, path: string, ttl: number) {
    return Promise.resolve(
      `https://fake.storage/signed/${bucket}/${path}?ttl=${ttl}`,
    );
  }
}

export const CONTACT = {
  phone: '11987654321',
  zipCode: '01310100',
  street: 'Avenida Paulista',
  streetNumber: '1000',
  complement: 'Sala 12',
  district: 'Bela Vista',
  city: 'São Paulo',
  state: 'SP',
};

export async function createTestApp() {
  const prisma = createFakePrisma();
  const storage = new FakeStorage();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(prisma)
    .overrideProvider(StorageService)
    .useValue(storage)
    .compile();
  const app: INestApplication = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  const jwt = app.get(JwtService, { strict: false });
  const http = () => request(app.getHttpServer());
  const auth = (userId: string, role: string) => ({
    Authorization: `Bearer ${jwt.sign({ sub: userId, role })}`,
  });

  let n = 0;
  /** Cria usuário vendedor + loja direto no banco falso. */
  const addSeller = (
    status = 'APPROVED',
    document = '12345678000190',
    withContact = true,
  ) => {
    n++;
    const userId = `user-${n}`;
    const profileId = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    prisma.users.push({
      id: userId,
      name: `Vendedor ${n}`,
      email: `v${n}@e.com`,
      role: 'SELLER',
      passwordHash: 'x',
    });
    prisma.profiles.push({
      id: profileId,
      userId,
      storeName: `Loja ${n}`,
      document,
      description: 'Relógios',
      status,
      rejectionReason: null,
      reviewedAt: null,
      createdAt: new Date(),
      ...(withContact ? CONTACT : {}),
    });
    return { userId, profileId, headers: auth(userId, 'SELLER') };
  };
  const admin = () => {
    prisma.users.push({
      id: 'admin-1',
      name: 'Admin',
      email: 'admin@e.com',
      role: 'ADMIN',
      passwordHash: 'x',
    });
    return { userId: 'admin-1', headers: auth('admin-1', 'ADMIN') };
  };
  let c = 0;
  const addCustomer = () => {
    c++;
    const userId = `cust-${c}`;
    prisma.users.push({
      id: userId,
      name: `Cliente ${c}`,
      email: `c${c}@e.com`,
      role: 'CUSTOMER',
      passwordHash: 'x',
    });
    return { userId, headers: auth(userId, 'CUSTOMER') };
  };
  let l = 0;
  /** Insere um anúncio direto no banco falso (padrão: ativo, novo, estoque 1, R$ 1.000 + R$ 20 de frete). */
  const addListing = (sellerId: string, over: Record<string, unknown> = {}) => {
    l++;
    const id = randomUUID();
    prisma.listings.push({
      id,
      sellerId,
      kind: 'WATCH',
      slug: `anuncio-${l}`,
      title: `Relógio ${l}`,
      brand: 'Aurel',
      description: 'desc',
      priceCents: 100000,
      shippingCents: 2000,
      stock: 1,
      condition: 'NEW',
      status: 'ACTIVE',
      rejectionReason: null,
      serialNumber: 'SN',
      invoiceKey: null,
      hasPapers: false,
      originalityDeclared: true,
      verifiedOriginal: false,
      reviewedAt: null,
      reviewedById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...over,
    });
    return id as string;
  };
  return {
    app,
    prisma: prisma as any,
    storage,
    http,
    auth,
    addSeller,
    admin,
    addCustomer,
    addListing,
  };
}

export const watchBody = (over: Record<string, unknown> = {}) => ({
  kind: 'WATCH',
  title: 'Relógio Clássico Ônix',
  brand: 'Aurel',
  description: 'Caixa em aço, mostrador preto.',
  priceCents: 450000,
  shippingCents: 2500,
  stock: 1,
  condition: 'USED',
  serialNumber: 'SN-998877',
  hasPapers: false,
  originalityDeclared: true,
  watch: {
    category: 'Clássicos',
    movement: 'Automático',
    caseMaterial: 'Aço inoxidável',
    strap: 'Couro',
    dial: 'Preto',
    diameterMm: 40,
    glass: 'Safira',
    waterResistance: '50m',
    highlights: ['Fundo transparente'],
  },
  ...over,
});
