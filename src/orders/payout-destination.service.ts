import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PayoutDestination, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewPayoutDestinationDto, SavePayoutDestinationDto } from './dto/payout-destination.dto';

const digits = (value: string) => value.replace(/\D/g, '');

function fields(dto: SavePayoutDestinationDto) {
  const holderName = dto.holderName.trim();
  const holderDocument = digits(dto.holderDocument);
  if (holderName.length < 3 || ![11, 14].includes(holderDocument.length)) throw new BadRequestException('Titular inválido');
  if (dto.kind === 'PIX') {
    const pixKeyType = dto.pixKeyType;
    const pixKey = dto.pixKey?.trim() || '';
    if (!pixKeyType || !pixKey) throw new BadRequestException('Informe o tipo e a chave Pix');
    if ((pixKeyType === 'CPF' && holderDocument.length !== 11) || (pixKeyType === 'CNPJ' && holderDocument.length !== 14))
      throw new BadRequestException('Tipo da chave Pix não confere com o documento');
    if ((pixKeyType === 'CPF' || pixKeyType === 'CNPJ') && digits(pixKey) !== holderDocument)
      throw new BadRequestException('Chave Pix deve pertencer ao titular');
    if (pixKeyType === 'EMAIL' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pixKey)) throw new BadRequestException('E-mail Pix inválido');
    if (pixKeyType === 'PHONE' && !/^\+55\d{10,11}$/.test(pixKey)) throw new BadRequestException('Telefone Pix deve começar com +55');
    if (pixKeyType === 'EVP' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pixKey))
      throw new BadRequestException('Chave Pix aleatória inválida');
    return { kind: 'PIX' as const, holderName, holderDocument, pixKeyType, pixKey,
      bankCode: null, agency: null, account: null, accountDigit: null, accountType: null };
  }
  if (!dto.bankCode || !dto.agency || !dto.account || !dto.accountDigit || !dto.accountType)
    throw new BadRequestException('Informe todos os dados bancários');
  return { kind: 'BANK' as const, holderName, holderDocument, pixKeyType: null, pixKey: null,
    bankCode: dto.bankCode, agency: dto.agency, account: dto.account, accountDigit: dto.accountDigit.toUpperCase(), accountType: dto.accountType };
}

export function destinationSnapshot(destination: PayoutDestination): Prisma.InputJsonObject {
  return {
    id: destination.id, version: destination.version, kind: destination.kind,
    holderName: destination.holderName, holderDocument: destination.holderDocument,
    pixKeyType: destination.pixKeyType, pixKey: destination.pixKey,
    bankCode: destination.bankCode, agency: destination.agency,
    account: destination.account, accountDigit: destination.accountDigit, accountType: destination.accountType,
  } as Prisma.InputJsonObject;
}

@Injectable()
export class PayoutDestinationService {
  constructor(private readonly prisma: PrismaService) {}

  private async seller(userId: string) {
    const seller = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!seller) throw new NotFoundException('Loja não encontrada');
    return seller;
  }

  async mine(userId: string) {
    const seller = await this.seller(userId);
    return this.prisma.payoutDestination.findUnique({ where: { sellerId: seller.id } });
  }

  async save(userId: string, dto: SavePayoutDestinationDto) {
    const seller = await this.seller(userId);
    const data = fields(dto);
    if (data.holderDocument !== digits(seller.document))
      throw new BadRequestException('Documento do titular deve ser o mesmo da loja');
    return this.prisma.payoutDestination.upsert({
      where: { sellerId: seller.id },
      create: { sellerId: seller.id, ...data },
      update: { ...data, status: 'PENDING', version: { increment: 1 }, reviewNote: null, reviewedAt: null, reviewedById: null },
    });
  }

  async adminList() {
    return this.prisma.payoutDestination.findMany({
      include: { seller: { select: { storeName: true, document: true, status: true } } },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async decision(adminId: string, id: string, approved: boolean, dto: ReviewPayoutDestinationDto) {
    const destination = await this.prisma.payoutDestination.findUnique({ where: { id }, include: { seller: true } });
    if (!destination) throw new NotFoundException('Destino de repasse não encontrado');
    if (destination.version !== dto.expectedVersion) throw new ConflictException('Dados de recebimento mudaram; confira novamente');
    if (destination.status !== 'PENDING') throw new ConflictException('Destino já foi revisado');
    if (digits(destination.seller.document) !== destination.holderDocument)
      throw new ConflictException('Documento do titular não confere com a loja');
    if (!approved && !dto.note?.trim()) throw new BadRequestException('Informe o motivo da rejeição');
    const updated = await this.prisma.payoutDestination.updateMany({
      where: { id, version: dto.expectedVersion, status: 'PENDING' },
      data: { status: approved ? 'VERIFIED' : 'REJECTED', reviewNote: dto.note?.trim() || null, reviewedAt: new Date(), reviewedById: adminId },
    });
    if (updated.count !== 1) throw new ConflictException('Dados de recebimento mudaram; confira novamente');
    return this.prisma.payoutDestination.findUniqueOrThrow({ where: { id } });
  }
}
