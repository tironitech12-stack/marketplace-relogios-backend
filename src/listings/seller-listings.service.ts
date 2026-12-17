import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'crypto';
import {
  ALLOWED_IMAGE_TYPES,
  MAX_PHOTO_BYTES,
  StorageService,
} from '../storage/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddPhotoDto,
  CreateListingDto,
  UpdateListingDto,
  UploadUrlDto,
} from './dto/listing.dto';
import { isValidNfeKey, normalizeNfeKey } from './rules/nfe-key';
import { makeSlug } from './rules/slug';
import { checkSubmittable } from './rules/submit-rules';
import { isContactComplete } from '../sellers/contact';

const INCLUDE = { watchSpec: true, strapSpec: true, photos: true } as const;
const EDITABLE = ['DRAFT', 'REJECTED', 'ACTIVE'];
const MAX_PUBLIC_PHOTOS = 8;
const MAX_PROOF_PHOTOS = 10;

/** `undefined` = não mexe; ''/null = limpa; texto = valida e normaliza. */
function cleanKey(raw: string | null | undefined) {
  if (raw === undefined) return undefined;
  if (raw === null || raw.trim() === '') return null;
  if (!isValidNfeKey(raw))
    throw new BadRequestException('A chave da NF-e informada é inválida');
  return normalizeNfeKey(raw);
}
const cleanText = (raw: string | null | undefined) =>
  raw === undefined ? undefined : raw === null || raw === '' ? null : raw;

@Injectable()
export class SellerListingsService {
  private readonly logger = new Logger(SellerListingsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private async sellerId(userId: string) {
    const p = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!p) throw new NotFoundException('Você ainda não tem uma loja');
    return p.id;
  }

  private async mine(userId: string, id: string) {
    const sellerId = await this.sellerId(userId);
    const l = await this.prisma.listing.findFirst({
      where: { id, sellerId },
      include: INCLUDE,
    });
    if (!l) throw new NotFoundException('Anúncio não encontrado');
    return l;
  }

  async create(userId: string, dto: CreateListingDto) {
    const sellerId = await this.sellerId(userId);
    const invoiceKey = cleanKey(dto.invoiceKey);
    return this.prisma.listing.create({
      data: {
        sellerId,
        kind: dto.kind,
        slug: makeSlug(dto.title, randomBytes(3).toString('hex')),
        title: dto.title,
        brand: dto.brand,
        description: dto.description,
        priceCents: dto.priceCents,
        shippingCents: dto.shippingCents ?? 0,
        stock: dto.stock ?? 1,
        condition: dto.condition,
        serialNumber: cleanText(dto.serialNumber) ?? null,
        invoiceKey: invoiceKey ?? null,
        hasPapers: dto.hasPapers ?? false,
        originalityDeclared: dto.originalityDeclared ?? false,
        ...(dto.kind === 'WATCH' && dto.watch
          ? { watchSpec: { create: dto.watch } }
          : {}),
        ...(dto.kind === 'STRAP' && dto.strap
          ? { strapSpec: { create: dto.strap } }
          : {}),
      },
      include: INCLUDE,
    });
  }

  async list(userId: string) {
    const sellerId = await this.sellerId(userId);
    return this.prisma.listing.findMany({
      where: { sellerId },
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  }

  get(userId: string, id: string) {
    return this.mine(userId, id);
  }

  async update(userId: string, id: string, dto: UpdateListingDto) {
    const l = await this.mine(userId, id);
    if (!EDITABLE.includes(l.status))
      throw new ConflictException(
        l.status === 'IN_REVIEW'
          ? 'O anúncio está em análise e não pode ser editado'
          : 'Este anúncio não pode ser editado',
      );
    const invoiceKey = cleanKey(dto.invoiceKey);
    const { watch, strap, ...fields } = dto;
    return this.prisma.listing.update({
      where: { id },
      data: {
        ...fields,
        serialNumber: cleanText(dto.serialNumber),
        invoiceKey,
        // Qualquer edição exige nova análise: nada sem revisão continua à venda.
        status: 'DRAFT',
        rejectionReason: null,
        verifiedOriginal: false,
        reviewedAt: null,
        ...(l.kind === 'WATCH' && watch
          ? { watchSpec: { update: watch } }
          : {}),
        ...(l.kind === 'STRAP' && strap
          ? { strapSpec: { update: strap } }
          : {}),
      },
      include: INCLUDE,
    });
  }

  async remove(userId: string, id: string) {
    const l = await this.mine(userId, id);
    if (!['DRAFT', 'REJECTED'].includes(l.status))
      throw new ConflictException(
        'Só é possível excluir rascunhos ou anúncios rejeitados',
      );
    const orders = await this.prisma.orderItem.count({
      where: { listingId: id },
    });
    if (orders > 0)
      throw new ConflictException(
        'Anúncio com pedidos não pode ser excluído; edite-o ou peça a suspensão',
      );
    await this.prisma.listing.delete({ where: { id } });
    await Promise.all(l.photos.map((photo) => this.cleanupPhoto(photo)));
    return { deleted: true };
  }

  /** A exclusão no banco já ocorreu. Falhas no Storage precisam de limpeza posterior. */
  private async cleanupPhoto(photo: {
    purpose: 'PUBLIC' | 'PROOF';
    storageKey: string;
  }) {
    if (!this.storage.isConfigured()) {
      this.logger.warn(`Storage indisponível para limpeza de ${photo.storageKey}`);
      return;
    }
    try {
      await this.storage.remove(this.storage.bucketFor(photo.purpose), photo.storageKey);
    } catch {
      this.logger.warn(`Falha ao limpar arquivo do Storage: ${photo.storageKey}`);
    }
  }

  private requireStorage() {
    if (!this.storage.isConfigured())
      throw new ServiceUnavailableException(
        'O armazenamento de fotos ainda não está configurado',
      );
  }

  private async assertPhotoSlot(
    userId: string,
    id: string,
    purpose: 'PUBLIC' | 'PROOF',
  ) {
    const l = await this.mine(userId, id);
    if (!['DRAFT', 'REJECTED'].includes(l.status))
      throw new ConflictException(
        'Edite o anúncio (volta para rascunho) antes de alterar as fotos',
      );
    const count = await this.prisma.listingPhoto.count({
      where: { listingId: id, purpose },
    });
    const max = purpose === 'PUBLIC' ? MAX_PUBLIC_PHOTOS : MAX_PROOF_PHOTOS;
    if (count >= max)
      throw new BadRequestException(`Limite de ${max} fotos atingido`);
    return count;
  }

  async createUploadUrl(userId: string, id: string, dto: UploadUrlDto) {
    this.requireStorage();
    await this.assertPhotoSlot(userId, id, dto.purpose);
    const ext = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    }[dto.contentType];
    const storageKey = `${id}/${randomUUID()}.${ext}`;
    const bucket = this.storage.bucketFor(dto.purpose);
    const ticket = await this.storage.createUploadTicket(bucket, storageKey);
    return {
      storageKey,
      bucket,
      contentType: dto.contentType,
      maxBytes: MAX_PHOTO_BYTES,
      ...ticket,
    };
  }

  async addPhoto(userId: string, id: string, dto: AddPhotoDto) {
    this.requireStorage();
    const count = await this.assertPhotoSlot(userId, id, dto.purpose);
    if (
      !dto.storageKey.startsWith(`${id}/`) ||
      dto.storageKey.includes('..') ||
      dto.storageKey.includes('//')
    )
      throw new BadRequestException(
        'A chave da foto deve ficar dentro da pasta do anúncio',
      );
    const dup = await this.prisma.listingPhoto.findFirst({
      where: { storageKey: dto.storageKey },
    });
    if (dup) throw new ConflictException('Esta foto já foi registrada');
    const bucket = this.storage.bucketFor(dto.purpose);
    const info = await this.storage.getObjectInfo(bucket, dto.storageKey);
    if (!info)
      throw new BadRequestException(
        'Arquivo não encontrado: envie a foto antes de registrá-la',
      );
    const okType = (ALLOWED_IMAGE_TYPES as readonly string[]).includes(
      info.contentType,
    );
    if (!okType || info.size > MAX_PHOTO_BYTES || info.size <= 0) {
      await this.storage.remove(bucket, dto.storageKey);
      throw new BadRequestException(
        'A foto deve ser JPEG, PNG ou WebP de até 5 MB',
      );
    }
    await this.prisma.listingPhoto.create({
      data: {
        listingId: id,
        storageKey: dto.storageKey,
        purpose: dto.purpose,
        position: count,
      },
    });
    return this.mine(userId, id);
  }

  async removePhoto(userId: string, id: string, photoId: string) {
    const l = await this.mine(userId, id);
    if (!['DRAFT', 'REJECTED'].includes(l.status))
      throw new ConflictException(
        'Edite o anúncio (volta para rascunho) antes de alterar as fotos',
      );
    const photo = await this.prisma.listingPhoto.findFirst({
      where: { id: photoId, listingId: id },
    });
    if (!photo) throw new NotFoundException('Foto não encontrada');
    await this.prisma.listingPhoto.delete({ where: { id: photoId } });
    await this.cleanupPhoto(photo);
    return this.mine(userId, id);
  }

  async copyProofToPublic(userId: string, id: string, photoId: string) {
    this.requireStorage();
    const count = await this.assertPhotoSlot(userId, id, 'PUBLIC');
    const source = await this.prisma.listingPhoto.findFirst({ where: { id: photoId, listingId: id, purpose: 'PROOF' } });
    if (!source) throw new NotFoundException('Foto de prova não encontrada');
    const privateBucket = this.storage.bucketFor('PROOF');
    const publicBucket = this.storage.bucketFor('PUBLIC');
    const info = await this.storage.getObjectInfo(privateBucket, source.storageKey);
    if (!info || !(ALLOWED_IMAGE_TYPES as readonly string[]).includes(info.contentType) || info.size <= 0 || info.size > MAX_PHOTO_BYTES)
      throw new BadRequestException('A foto de prova não pode ser copiada para a vitrine');
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[info.contentType];
    const key = `${id}/public-from-${photoId}.${ext}`;
    if (await this.prisma.listingPhoto.findFirst({ where: { storageKey: key } }))
      throw new ConflictException('Esta foto já foi adicionada à vitrine');
    await this.storage.copyObject(privateBucket, source.storageKey, publicBucket, key, info.contentType);
    try {
      await this.prisma.listingPhoto.create({ data: { listingId: id, storageKey: key, purpose: 'PUBLIC', position: count } });
    } catch (error) {
      await this.storage.remove(publicBucket, key).catch(() => undefined);
      throw error;
    }
    return this.mine(userId, id);
  }

  async submit(userId: string, id: string) {
    const l = await this.mine(userId, id);
    if (!['DRAFT', 'REJECTED'].includes(l.status))
      throw new ConflictException('Este anúncio não pode ser enviado agora');
    const profile = await this.prisma.sellerProfile.findUnique({
      where: { userId },
    });
    const issues = checkSubmittable({
      kind: l.kind,
      condition: l.condition,
      serialNumber: l.serialNumber,
      invoiceKey: l.invoiceKey,
      originalityDeclared: l.originalityDeclared,
      proofPhotoCount: l.photos.filter((p) => p.purpose === 'PROOF').length,
      publicPhotoCount: l.photos.filter((p) => p.purpose === 'PUBLIC').length,
      sellerContactComplete: isContactComplete(profile),
    });
    if (issues.length > 0) throw new BadRequestException(issues);
    return this.prisma.listing.update({
      where: { id },
      data: { status: 'IN_REVIEW', rejectionReason: null },
      include: INCLUDE,
    });
  }
}
