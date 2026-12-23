import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

type Actor = 'CUSTOMER' | 'SELLER' | 'ADMIN';
const INCLUDE = {
  messages: { orderBy: { createdAt: 'asc' as const } },
  order: { select: { id: true, status: true, trackingCode: true, buyerId: true, sellerId: true,
    items: { select: { title: true } }, buyer: { select: { name: true } }, seller: { select: { storeName: true, userId: true } } } },
} as const;

@Injectable()
export class DeliveryIssuesService {
  constructor(private readonly prisma: PrismaService) {}

  private async sellerId(userId: string) {
    const seller = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Loja não encontrada');
    return seller.id;
  }

  private async issueFor(id: string, userId: string, role: Actor) {
    const issue = await this.prisma.deliveryIssue.findUnique({ where: { id }, include: INCLUDE });
    if (!issue || (role === 'CUSTOMER' && issue.order.buyerId !== userId) ||
      (role === 'SELLER' && issue.order.seller.userId !== userId))
      throw new NotFoundException('Ocorrência não encontrada');
    return issue;
  }

  async list(userId: string, role: Actor) {
    const where = role === 'CUSTOMER' ? { order: { buyerId: userId } } :
      role === 'SELLER' ? { order: { sellerId: await this.sellerId(userId) } } : {};
    return this.prisma.deliveryIssue.findMany({ where, include: INCLUDE, orderBy: { updatedAt: 'desc' } });
  }

  async open(buyerId: string, orderId: string, body: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, buyerId } });
    if (!order) throw new NotFoundException('Pedido não encontrado');
    if (order.status !== 'SHIPPED') throw new ConflictException('A ocorrência de entrega pode ser aberta após o envio e antes da confirmação do recebimento');
    try {
      const id = await this.prisma.$transaction(async tx => {
        const issue = await tx.deliveryIssue.create({ data: { orderId } });
        await tx.deliveryIssueMessage.create({ data: { issueId: issue.id, authorId: buyerId, authorRole: 'CUSTOMER', body } });
        return issue.id;
      });
      return this.issueFor(id, buyerId, 'CUSTOMER');
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Este pedido já possui uma ocorrência de entrega');
      throw error;
    }
  }

  async reply(id: string, userId: string, role: Actor, body: string) {
    const issue = await this.issueFor(id, userId, role);
    if (role !== 'CUSTOMER' && issue.status === 'RESOLVED') throw new ConflictException('Ocorrência encerrada. O comprador pode reabri-la se o problema continuar');
    await this.prisma.$transaction(async tx => {
      const next = role === 'CUSTOMER' ? 'WAITING_SELLER' : role === 'SELLER' ? 'WAITING_BUYER' : issue.status;
      const updated = await tx.deliveryIssue.updateMany({ where: { id, status: issue.status }, data: { status: next, resolvedAt: null } });
      if (!updated.count) throw new ConflictException('A ocorrência mudou. Atualize a página antes de responder');
      await tx.deliveryIssueMessage.create({ data: { issueId: id, authorId: userId, authorRole: role, body } });
    });
    return this.issueFor(id, userId, role);
  }

  async resolve(id: string, adminId: string, body: string) {
    const issue = await this.issueFor(id, adminId, 'ADMIN');
    if (issue.status === 'RESOLVED') throw new ConflictException('Ocorrência já encerrada');
    await this.prisma.$transaction(async tx => {
      const updated = await tx.deliveryIssue.updateMany({ where: { id, status: issue.status }, data: { status: 'RESOLVED', resolvedAt: new Date() } });
      if (!updated.count) throw new ConflictException('A ocorrência mudou. Atualize a página antes de encerrar');
      await tx.deliveryIssueMessage.create({ data: { issueId: id, authorId: adminId, authorRole: 'ADMIN', body } });
    });
    return this.issueFor(id, adminId, 'ADMIN');
  }
}
