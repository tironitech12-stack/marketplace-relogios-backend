import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { prismaAdapter } from '../src/prisma/prisma-adapter';

const target = new URL(process.env.DATABASE_URL ?? '');
if (target.hostname !== '127.0.0.1' || target.port !== '55432' || target.pathname !== '/dialharbor_homologacao') {
  throw new Error('Simulação bloqueada fora do banco local de homologação');
}
const orderId = process.argv[2];
if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) throw new Error('Informe o UUID do pedido');

const prisma = new PrismaClient({ adapter: prismaAdapter() });
async function main() {
  const result = await prisma.order.updateMany({
    where: { id: orderId, status: 'PENDING_PAYMENT', paymentSessionId: null },
    data: { status: 'PAID', paidAt: new Date() },
  });
  if (result.count !== 1) throw new Error('Pedido local não encontrado ou não aguarda pagamento');
  console.log(`Pagamento simulado para ${orderId}. Nenhuma cobrança foi criada.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
