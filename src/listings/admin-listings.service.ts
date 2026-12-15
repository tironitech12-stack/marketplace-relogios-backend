import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ListingStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const DETAIL = {
  watchSpec: true,
  strapSpec: true,
  photos: true,
  seller: true,
  reviewLogs: true,
} as const;

type Action = 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE';

@Injectable()
export class AdminListingsService {
  constructor(private readonly prisma: PrismaService) {}

  list(status: ListingStatus = 'IN_REVIEW') {
    return this.prisma.listing.findMany({
      where: { status },
      include: { watchSpec: true, strapSpec: true, photos: true, seller: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async get(id: string) {
    const l = await this.prisma.listing.findFirst({
      where: { id },
      include: DETAIL,
    });
    if (!l) throw new NotFoundException('Anúncio não encontrado');
    return l;
  }

  async approve(adminId: string, id: string) {
    const l = await this.require(id, ['IN_REVIEW'], 'aprovado');
    return this.transition(adminId, id, 'APPROVE', {
      status: 'ACTIVE',
      rejectionReason: null,
      // Selo só com comprovante (chave de nota ou papéis declarados).
      verifiedOriginal: !!l.invoiceKey || l.hasPapers,
    });
  }

  async reject(adminId: string, id: string, reason: string) {
    await this.require(id, ['IN_REVIEW'], 'rejeitado');
    return this.transition(
      adminId,
      id,
      'REJECT',
      {
        status: 'REJECTED',
        rejectionReason: reason,
        verifiedOriginal: false,
      },
      reason,
    );
  }

  async suspend(adminId: string, id: string, reason: string) {
    await this.require(id, ['ACTIVE'], 'suspenso');
    return this.transition(
      adminId,
      id,
      'SUSPEND',
      {
        status: 'SUSPENDED',
        rejectionReason: reason,
      },
      reason,
    );
  }

  async reinstate(adminId: string, id: string) {
    await this.require(id, ['SUSPENDED'], 'reativado');
    return this.transition(adminId, id, 'REINSTATE', {
      status: 'ACTIVE',
      rejectionReason: null,
    });
  }

  private async require(id: string, allowed: ListingStatus[], verbo: string) {
    const l = await this.prisma.listing.findFirst({ where: { id } });
    if (!l) throw new NotFoundException('Anúncio não encontrado');
    if (!allowed.includes(l.status))
      throw new ConflictException(
        `Este anúncio não pode ser ${verbo} no estado atual (${l.status})`,
      );
    return l;
  }

  private async transition(
    adminId: string,
    id: string,
    action: Action,
    data: Record<string, unknown>,
    reason?: string,
  ) {
    // Estado e log na mesma escrita: a decisão do admin nunca fica sem registro.
    return this.prisma.listing.update({
      where: { id },
      data: {
        ...data,
        reviewedAt: new Date(),
        reviewedById: adminId,
        reviewLogs: { create: { adminId, action, reason: reason ?? null } },
      },
      include: DETAIL,
    });
  }
}
