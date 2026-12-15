/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { VISIBLE_LISTING } from '../listings/visibility';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async add(userId: string, listingId: string, quantity: number) {
    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, ...VISIBLE_LISTING },
    });
    if (!listing) throw new NotFoundException('Anúncio não encontrado');
    const existing = await this.prisma.cartItem.findUnique({
      where: { userId_listingId: { userId, listingId } },
    });
    const total = (existing?.quantity ?? 0) + quantity;
    this.assertStock(listing.stock, total);
    if (existing) {
      await this.prisma.cartItem.update({
        where: { userId_listingId: { userId, listingId } },
        data: { quantity: total },
      });
    } else {
      await this.prisma.cartItem.create({
        data: { userId, listingId, quantity },
      });
    }
    return this.get(userId);
  }

  async setQuantity(userId: string, listingId: string, quantity: number) {
    const existing = await this.prisma.cartItem.findUnique({
      where: { userId_listingId: { userId, listingId } },
    });
    if (!existing) throw new NotFoundException('Item não está no carrinho');
    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, ...VISIBLE_LISTING },
    });
    if (!listing) throw new NotFoundException('Anúncio indisponível');
    this.assertStock(listing.stock, quantity);
    await this.prisma.cartItem.update({
      where: { userId_listingId: { userId, listingId } },
      data: { quantity },
    });
    return this.get(userId);
  }

  async remove(userId: string, listingId: string) {
    const { count } = await this.prisma.cartItem.deleteMany({
      where: { userId, listingId },
    });
    if (count === 0) throw new NotFoundException('Item não está no carrinho');
    return this.get(userId);
  }

  async clear(userId: string) {
    await this.prisma.cartItem.deleteMany({ where: { userId } });
    return this.get(userId);
  }

  /** Carrinho agrupado por loja; item indisponível fica listado, marcado e fora dos totais. */
  async get(userId: string) {
    const rows: any[] = await this.prisma.cartItem.findMany({
      where: { userId },
      include: {
        listing: { include: { seller: true, photos: true } },
      } as never,
      orderBy: { createdAt: 'asc' },
    });
    const groups = new Map<string, any>();
    for (const row of rows) {
      const l = row.listing;
      const available =
        l.status === 'ACTIVE' &&
        l.seller.status === 'APPROVED' &&
        l.stock >= row.quantity;
      let g = groups.get(l.sellerId);
      if (!g) {
        g = {
          seller: { id: l.sellerId, storeName: l.seller.storeName },
          items: [],
          subtotalCents: 0,
          shippingCents: 0,
          totalCents: 0,
        };
        groups.set(l.sellerId, g);
      }
      const photo = (l.photos as any[])
        .filter((p) => p.purpose === 'PUBLIC')
        .sort((a, b) => a.position - b.position)[0];
      g.items.push({
        listingId: l.id,
        slug: l.slug,
        title: l.title,
        brand: l.brand,
        priceCents: l.priceCents,
        shippingCents: l.shippingCents,
        quantity: row.quantity,
        stock: l.stock,
        available,
        photos: photo
          ? [
              {
                storageKey: photo.storageKey as string,
                purpose: 'PUBLIC' as const,
                position: photo.position as number,
              },
            ]
          : [],
      });
      if (available) {
        g.subtotalCents += l.priceCents * row.quantity;
        g.shippingCents += l.shippingCents;
      }
      g.totalCents = g.subtotalCents + g.shippingCents;
    }
    const list = [...groups.values()];
    return {
      groups: list,
      totalCents: list.reduce((n, g) => n + g.totalCents, 0),
    };
  }

  private assertStock(stock: number, wanted: number) {
    if (wanted > stock)
      throw new ConflictException(
        `Só há ${stock} unidade(s) disponível(is) deste anúncio`,
      );
  }
}
