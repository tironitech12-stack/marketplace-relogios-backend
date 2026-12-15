import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ListListingsQueryDto } from './dto/list-listings-query.dto';

const INCLUDE = {
  watchSpec: true,
  strapSpec: true,
  photos: true,
  seller: true,
} as const;

/** Só anúncios ativos, com estoque e de loja aprovada aparecem para o público. */
const VISIBLE = {
  status: 'ACTIVE',
  stock: { gte: 1 },
  seller: { status: 'APPROVED' },
} as const;

/** CNPJ aparece inteiro (exigência do Decreto 7.962/2013); CPF é mascarado. */
export function publicDocument(document: string): string {
  const d = document.replace(/\D/g, '');
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : d;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * CNPJ: telefone e endereço completos (identificação do fornecedor, Decreto 7.962/2013).
 * CPF: pessoa física não expõe telefone nem endereço — só cidade e UF.
 */
function publicSeller(s: any) {
  const isCnpj = s.document.replace(/\D/g, '').length === 14;
  const hasAddress = !!(s.city && s.state);
  return {
    storeName: s.storeName,
    document: publicDocument(s.document),
    phone: isCnpj ? (s.phone ?? null) : null,
    address: !hasAddress
      ? null
      : isCnpj
        ? {
            zipCode: s.zipCode,
            street: s.street,
            streetNumber: s.streetNumber,
            complement: s.complement ?? null,
            district: s.district,
            city: s.city,
            state: s.state,
          }
        : { city: s.city, state: s.state },
  };
}

/** Monta só os campos públicos; série, chave da nota e fotos de prova nunca saem daqui. */
function toPublic(l: any) {
  return {
    id: l.id,
    kind: l.kind,
    slug: l.slug,
    title: l.title,
    brand: l.brand,
    description: l.description,
    priceCents: l.priceCents,
    shippingCents: l.shippingCents,
    totalCents: l.priceCents + l.shippingCents,
    stock: l.stock,
    condition: l.condition,
    verifiedOriginal: l.verifiedOriginal,
    watch: l.watchSpec ?? null,
    strap: l.strapSpec ?? null,
    photos: (l.photos as any[])
      .filter((p) => p.purpose === 'PUBLIC')
      .sort((a, b) => a.position - b.position)
      .map((p) => ({ storageKey: p.storageKey, position: p.position })),
    seller: publicSeller(l.seller),
  };
}

@Injectable()
export class PublicListingsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: ListListingsQueryDto) {
    const and: Prisma.ListingWhereInput[] = [];
    if (q.q) {
      and.push({
        OR: [
          { title: { contains: q.q, mode: 'insensitive' as const } },
          { brand: { contains: q.q, mode: 'insensitive' as const } },
          { description: { contains: q.q, mode: 'insensitive' as const } },
        ],
      });
    }
    const where: Prisma.ListingWhereInput = {
      ...VISIBLE,
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.condition ? { condition: q.condition } : {}),
      ...(q.brand
        ? { brand: { equals: q.brand, mode: 'insensitive' as const } }
        : {}),
      ...(q.category ? { watchSpec: { category: q.category } } : {}),
      ...(q.minPrice !== undefined || q.maxPrice !== undefined
        ? {
            priceCents: {
              ...(q.minPrice !== undefined ? { gte: q.minPrice } : {}),
              ...(q.maxPrice !== undefined ? { lte: q.maxPrice } : {}),
            },
          }
        : {}),
      ...(and.length ? { AND: and } : {}),
    };
    const orderBy: Prisma.ListingOrderByWithRelationInput[] =
      q.sort === 'price_asc'
        ? [{ priceCents: 'asc' }, { createdAt: 'desc' }]
        : q.sort === 'price_desc'
          ? [{ priceCents: 'desc' }, { createdAt: 'desc' }]
          : [{ createdAt: 'desc' }];
    const [rows, total] = await Promise.all([
      this.prisma.listing.findMany({
        where,
        include: INCLUDE,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.listing.count({ where }),
    ]);
    return {
      items: rows.map(toPublic),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async getBySlug(slug: string) {
    const l = await this.prisma.listing.findFirst({
      where: { slug, ...VISIBLE },
      include: INCLUDE,
    });
    if (!l) throw new NotFoundException('Anúncio não encontrado');
    return toPublic(l);
  }
}
