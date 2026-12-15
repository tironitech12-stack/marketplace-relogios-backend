/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomUUID } from 'crypto';
import { createTestApp } from './support/app';
import { validNfeKey } from './support/nfe';

describe('Análise de anúncios pelo admin (e2e)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let adm: ReturnType<typeof t.admin>;
  let seller: ReturnType<typeof t.addSeller>;

  beforeEach(async () => {
    t = await createTestApp();
    adm = t.admin();
    seller = t.addSeller();
  });
  afterEach(async () => {
    await t.app.close();
  });

  function addListing(over: Record<string, unknown> = {}) {
    const row = {
      id: randomUUID(),
      sellerId: seller.profileId,
      kind: 'WATCH',
      slug: `relogio-${randomUUID().slice(0, 6)}`,
      title: 'Relógio Teste',
      brand: 'Aurel',
      description: 'desc',
      priceCents: 100000,
      shippingCents: 0,
      stock: 1,
      condition: 'USED',
      status: 'IN_REVIEW',
      rejectionReason: null,
      serialNumber: 'SN-1',
      invoiceKey: null,
      hasPapers: false,
      originalityDeclared: true,
      verifiedOriginal: false,
      reviewedAt: null,
      reviewedById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...over,
    };
    t.prisma.listings.push(row);
    t.prisma.photos.push({
      id: randomUUID(),
      listingId: row.id,
      storageKey: `${row.id}/p.jpg`,
      purpose: 'PROOF',
      position: 0,
    });
    return row;
  }
  const post = (path: string, body?: object, h = adm.headers) =>
    t.http().post(path).set(h).send(body);

  it('só admin acessa; fila padrão traz apenas anúncios em análise', async () => {
    addListing();
    addListing({ status: 'DRAFT' });
    expect(
      (await t.http().get('/admin/listings').set(seller.headers)).status,
    ).toBe(403);
    const res = await t.http().get('/admin/listings').set(adm.headers);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].seller.storeName).toBe('Loja 1');
  });

  it('detalhe mostra série, chave e fotos de prova ao admin', async () => {
    const l = addListing({ invoiceKey: validNfeKey() });
    const res = await t.http().get(`/admin/listings/${l.id}`).set(adm.headers);
    expect(res.status).toBe(200);
    expect(res.body.serialNumber).toBe('SN-1');
    expect(res.body.invoiceKey).toBe(validNfeKey());
    expect(res.body.photos[0].purpose).toBe('PROOF');
    expect(
      (await t.http().get(`/admin/listings/${randomUUID()}`).set(adm.headers))
        .status,
    ).toBe(404);
  });

  it('aprova com comprovante: ativo + selo de original verificado + log', async () => {
    const l = addListing({ invoiceKey: validNfeKey() });
    const res = await post(`/admin/listings/${l.id}/approve`);
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('ACTIVE');
    expect(res.body.verifiedOriginal).toBe(true);
    expect(t.prisma.reviewLogs).toEqual([
      expect.objectContaining({
        listingId: l.id,
        adminId: adm.userId,
        action: 'APPROVE',
      }),
    ]);
  });

  it('aprova usado sem comprovante: ativo, porém sem selo', async () => {
    const l = addListing();
    const res = await post(`/admin/listings/${l.id}/approve`);
    expect(res.body.status).toBe('ACTIVE');
    expect(res.body.verifiedOriginal).toBe(false);
  });

  it('papéis declarados também dão o selo', async () => {
    const l = addListing({ hasPapers: true });
    const res = await post(`/admin/listings/${l.id}/approve`);
    expect(res.body.verifiedOriginal).toBe(true);
  });

  it('só aprova/rejeita o que está em análise (409)', async () => {
    const l = addListing({ status: 'DRAFT' });
    expect((await post(`/admin/listings/${l.id}/approve`)).status).toBe(409);
    expect(
      (await post(`/admin/listings/${l.id}/reject`, { reason: 'x' })).status,
    ).toBe(409);
  });

  it('rejeição exige motivo e o vendedor enxerga o motivo', async () => {
    const l = addListing();
    expect((await post(`/admin/listings/${l.id}/reject`, {})).status).toBe(400);
    expect(
      (await post(`/admin/listings/${l.id}/reject`, { reason: '   ' })).status,
    ).toBe(400);
    const res = await post(`/admin/listings/${l.id}/reject`, {
      reason: 'Foto do fundo da caixa ilegível',
    });
    expect(res.body.status).toBe('REJECTED');
    const mine = await t
      .http()
      .get(`/seller/listings/${l.id}`)
      .set(seller.headers);
    expect(mine.body.rejectionReason).toBe('Foto do fundo da caixa ilegível');
  });

  it('suspende anúncio ativo e permite reativar; fora de estado dá 409', async () => {
    const ativo = addListing({ status: 'ACTIVE' });
    const emAnalise = addListing();
    expect(
      (await post(`/admin/listings/${emAnalise.id}/suspend`, { reason: 'x' }))
        .status,
    ).toBe(409);
    expect((await post(`/admin/listings/${ativo.id}/suspend`, {})).status).toBe(
      400,
    );
    const s = await post(`/admin/listings/${ativo.id}/suspend`, {
      reason: 'Denúncia de réplica',
    });
    expect(s.body.status).toBe('SUSPENDED');
    expect(
      (await post(`/admin/listings/${ativo.id}/reinstate`)).body.status,
    ).toBe('ACTIVE');
    expect((await post(`/admin/listings/${ativo.id}/reinstate`)).status).toBe(
      409,
    );
  });
});
