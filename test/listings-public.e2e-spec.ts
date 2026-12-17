/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomUUID } from 'crypto';
import { createTestApp } from './support/app';

describe('Vitrine pública (e2e)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let seller: ReturnType<typeof t.addSeller>;

  beforeEach(async () => {
    t = await createTestApp();
    seller = t.addSeller('APPROVED', '12345678000190');
  });
  afterEach(async () => {
    await t.app.close();
  });

  let seq = 0;
  function add(
    over: Record<string, unknown> = {},
    sellerId = seller.profileId,
  ) {
    seq++;
    const id = randomUUID();
    t.prisma.listings.push({
      id,
      sellerId,
      kind: 'WATCH',
      slug: `item-${seq}`,
      title: `Relógio ${seq}`,
      brand: 'Aurel',
      description: 'desc',
      priceCents: 100000 + seq,
      shippingCents: 2000,
      stock: 1,
      condition: 'NEW',
      status: 'ACTIVE',
      rejectionReason: 'motivo interno',
      serialNumber: 'SEGREDO-SN',
      invoiceKey: '1'.repeat(44),
      hasPapers: true,
      originalityDeclared: true,
      verifiedOriginal: true,
      reviewedAt: new Date(),
      reviewedById: 'admin-1',
      createdAt: new Date(2026, 0, seq),
      updatedAt: new Date(),
      ...over,
    });
    t.prisma.photos.push(
      {
        id: randomUUID(),
        listingId: id,
        storageKey: `${id}/pub.jpg`,
        purpose: 'PUBLIC',
        position: 0,
      },
      {
        id: randomUUID(),
        listingId: id,
        storageKey: `${id}/proof.jpg`,
        purpose: 'PROOF',
        position: 1,
      },
    );
    return id;
  }
  const get = (url: string) => t.http().get(url);

  it('lista só anúncios ativos, com estoque e de loja aprovada', async () => {
    add();
    add({ status: 'DRAFT' });
    add({ status: 'IN_REVIEW' });
    add({ status: 'SUSPENDED' });
    add({ stock: 0 });
    const rejeitada = t.addSeller('REJECTED');
    add({}, rejeitada.profileId);
    const res = await get('/listings');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items).toHaveLength(1);
  });

  it('nunca expõe série, chave de nota, motivo interno nem fotos de prova', async () => {
    add();
    const res = await get('/listings');
    const txt = JSON.stringify(res.body);
    expect(txt).not.toContain('SEGREDO-SN');
    expect(txt).not.toContain('1'.repeat(44));
    expect(txt).not.toContain('motivo interno');
    expect(txt).not.toContain('proof.jpg');
    expect(txt).not.toContain('reviewedById');
    expect(res.body.items[0].photos).toHaveLength(1);
    expect(res.body.items[0].verifiedOriginal).toBe(true);
    expect(res.body.items[0].totalCents).toBe(
      res.body.items[0].priceCents + 2000,
    );
  });

  it('filtra por tipo, marca, condição, categoria, faixa de preço e busca', async () => {
    add({
      title: 'Mergulho Azul',
      brand: 'Marinha',
      condition: 'USED',
      priceCents: 300000,
    });
    t.prisma.watchSpecs.push({
      listingId: t.prisma.listings.at(-1).id,
      category: 'Mergulho',
    });
    add({ kind: 'STRAP', title: 'Pulseira Couro', priceCents: 20000 });
    add({ title: 'Clássico Dourado', priceCents: 900000 });
    const q = async (qs: string) =>
      (await get(`/listings?${qs}`)).body.items.map((i: any) => i.title);
    expect(await q('kind=STRAP')).toEqual(['Pulseira Couro']);
    expect(await q('brand=marinha')).toEqual(['Mergulho Azul']);
    expect(await q('condition=USED')).toEqual(['Mergulho Azul']);
    expect(await q('minPrice=250000&maxPrice=500000')).toEqual([
      'Mergulho Azul',
    ]);
    expect(await q('category=Mergulho')).toEqual(['Mergulho Azul']);
    expect(await q('q=dourado')).toEqual(['Clássico Dourado']);
  });

  it('ordena por preço e pagina com total', async () => {
    add({ priceCents: 300 });
    add({ priceCents: 100 });
    add({ priceCents: 200 });
    const asc = await get('/listings?sort=price_asc&pageSize=2');
    expect(asc.body.items.map((i: any) => i.priceCents)).toEqual([100, 200]);
    expect(asc.body).toMatchObject({ total: 3, page: 1, pageSize: 2 });
    const p2 = await get('/listings?sort=price_asc&pageSize=2&page=2');
    expect(p2.body.items.map((i: any) => i.priceCents)).toEqual([300]);
    const desc = await get('/listings?sort=price_desc');
    expect(desc.body.items[0].priceCents).toBe(300);
  });

  it('rejeita parâmetros inválidos com 400', async () => {
    for (const qs of [
      'pageSize=51',
      'page=0',
      'sort=aleatorio',
      'minPrice=-1',
      'kind=CARRO',
    ])
      expect((await get(`/listings?${qs}`)).status).toBe(400);
  });

  it('detalhe por slug traz dados da loja e preço total; CPF vem mascarado', async () => {
    const id = add({ slug: 'meu-relogio' });
    const res = await get('/listings/meu-relogio');
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(id);
    expect(res.body.seller).toEqual({
      id: seller.profileId,
      storeName: 'Loja 1',
      document: '12345678000190',
      phone: '11987654321',
      address: {
        zipCode: '01310100',
        street: 'Avenida Paulista',
        streetNumber: '1000',
        complement: 'Sala 12',
        district: 'Bela Vista',
        city: 'São Paulo',
        state: 'SP',
      },
    });
    expect(res.body.totalCents).toBe(res.body.priceCents + 2000);
    expect(JSON.stringify(res.body)).not.toContain('SEGREDO-SN');

    const pf = t.addSeller('APPROVED', '12345678901');
    add({ slug: 'de-pessoa-fisica' }, pf.profileId);
    const r2 = await get('/listings/de-pessoa-fisica');
    expect(r2.body.seller.document).toBe('***.456.789-**');
    // Pessoa física: sem telefone nem endereço completo, só cidade e UF.
    expect(r2.body.seller.phone).toBeNull();
    expect(r2.body.seller.address).toEqual({ city: 'São Paulo', state: 'SP' });
    expect(JSON.stringify(r2.body)).not.toContain('Avenida Paulista');
  });

  it('detalhe de anúncio inativo ou de loja suspensa dá 404', async () => {
    add({ slug: 'rascunho', status: 'DRAFT' });
    const rej = t.addSeller('REJECTED');
    add({ slug: 'loja-suspensa' }, rej.profileId);
    expect((await get('/listings/rascunho')).status).toBe(404);
    expect((await get('/listings/loja-suspensa')).status).toBe(404);
    expect((await get('/listings/nao-existe')).status).toBe(404);
  });
});
