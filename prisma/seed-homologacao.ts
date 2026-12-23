import 'dotenv/config';
import { PrismaClient, OrderStatus } from '@prisma/client';
import { prismaAdapter } from '../src/prisma/prisma-adapter';
import * as bcrypt from 'bcryptjs';

const databaseUrl = process.env.DATABASE_URL ?? '';
const target = new URL(databaseUrl);
if (target.hostname !== '127.0.0.1' || target.port !== '55432' || target.pathname !== '/dialharbor_homologacao') {
  throw new Error('Seed de homologação bloqueado: use somente 127.0.0.1:55432/dialharbor_homologacao');
}

const prisma = new PrismaClient({ adapter: prismaAdapter() });
const ids = {
  buyer: '10000000-0000-4000-8000-000000000001',
  seller: '10000000-0000-4000-8000-000000000002',
  admin: '10000000-0000-4000-8000-000000000003',
  profile: '20000000-0000-4000-8000-000000000001',
  listing: '30000000-0000-4000-8000-000000000001',
};
const orderIds = {
  pending: '40000000-0000-4000-8000-000000000001',
  pendingExtra: '40000000-0000-4000-8000-000000000006',
  paid: '40000000-0000-4000-8000-000000000002',
  shipped: '40000000-0000-4000-8000-000000000003',
  delivered: '40000000-0000-4000-8000-000000000004',
  returning: '40000000-0000-4000-8000-000000000005',
};

async function main() {
  const passwordHash = await bcrypt.hash('DemoLocal!2026', 10);
  for (const user of [
    { id: ids.buyer, email: 'comprador.demo@dialharbor.local', name: 'Comprador Demo', role: 'CUSTOMER' as const },
    { id: ids.seller, email: 'vendedor.demo@dialharbor.local', name: 'Vendedor Demo', role: 'SELLER' as const },
    { id: ids.admin, email: 'admin.demo@dialharbor.local', name: 'Admin Demo', role: 'ADMIN' as const },
  ]) {
    await prisma.user.upsert({ where: { id: user.id }, create: { ...user, passwordHash }, update: { passwordHash } });
  }

  await prisma.sellerProfile.upsert({
    where: { id: ids.profile },
    create: {
      id: ids.profile, userId: ids.seller, storeName: 'Relojoaria Demo', document: '12345678909',
      description: 'Loja de homologação', status: 'APPROVED', phone: '11999999999',
      zipCode: '01310100', street: 'Avenida Exemplo', streetNumber: '100', district: 'Centro',
      city: 'São Paulo', state: 'SP',
    },
    update: {},
  });

  await prisma.listing.upsert({
    where: { id: ids.listing },
    create: {
      id: ids.listing, sellerId: ids.profile, kind: 'WATCH', slug: 'relogio-homologacao',
      title: 'Relógio de demonstração', brand: 'DialHarbor Demo', description: 'Produto fictício para homologação local.',
      priceCents: 100000, shippingCents: 2000, stock: 20, condition: 'USED', status: 'ACTIVE',
      originalityDeclared: true, verifiedOriginal: true,
      watchSpec: { create: { category: 'Demonstração', movement: 'Automático', caseMaterial: 'Aço', strap: 'Couro', dial: 'Azul', diameterMm: 40, glass: 'Safira', waterResistance: '50 m', highlights: ['Somente homologação'] } },
    },
    update: {},
  });

  const now = Date.now();
  const day = 86_400_000;
  const scenarios: { id: string; status: OrderStatus; paidAt?: Date; shippedAt?: Date; deliveredAt?: Date; trackingCode?: string }[] = [
    { id: orderIds.pending, status: 'PENDING_PAYMENT' },
    { id: orderIds.pendingExtra, status: 'PENDING_PAYMENT' },
    { id: orderIds.paid, status: 'PAID', paidAt: new Date(now - day) },
    { id: orderIds.shipped, status: 'SHIPPED', paidAt: new Date(now - 3 * day), shippedAt: new Date(now - day), trackingCode: 'DEMO123456BR' },
    { id: orderIds.delivered, status: 'DELIVERED', paidAt: new Date(now - 6 * day), shippedAt: new Date(now - 4 * day), deliveredAt: new Date(now - day), trackingCode: 'DEMO654321BR' },
    { id: orderIds.returning, status: 'DELIVERED', paidAt: new Date(now - 6 * day), shippedAt: new Date(now - 4 * day), deliveredAt: new Date(now - day), trackingCode: 'DEMO987654BR' },
  ];
  for (const scenario of scenarios) {
    await prisma.order.upsert({
      where: { id: scenario.id },
      create: {
        id: scenario.id, buyerId: ids.buyer, sellerId: ids.profile, status: scenario.status,
        subtotalCents: 100000, shippingCents: 2000, totalCents: 102000,
        commissionBps: 1200, commissionCents: 12000, sellerNetCents: 90000,
        recipientName: 'Comprador Demo', phone: '11999999999', zipCode: '01310100',
        street: 'Avenida Exemplo', streetNumber: '200', district: 'Centro', city: 'São Paulo', state: 'SP',
        expiresAt: new Date(now + day), paidAt: scenario.paidAt, shippedAt: scenario.shippedAt,
        deliveredAt: scenario.deliveredAt, trackingCode: scenario.trackingCode,
        payoutReleaseAt: scenario.deliveredAt ? new Date(scenario.deliveredAt.getTime() + 7 * day) : undefined,
        items: { create: { listingId: ids.listing, title: 'Relógio de demonstração', brand: 'DialHarbor Demo', unitPriceCents: 100000, shippingCents: 2000, quantity: 1 } },
      },
      update: {},
    });
  }
  await prisma.returnRequest.upsert({
    where: { orderId: orderIds.returning },
    create: { orderId: orderIds.returning, reason: 'DEFECT', details: 'Solicitação fictícia para testar a análise do admin.' },
    update: {},
  });
  console.log('Homologação local pronta: comprador, vendedor, admin e 6 pedidos fictícios.');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
