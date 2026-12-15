import { INestApplication } from '@nestjs/common';
import { createTestApp, watchBody } from './support/app';
import { validNfeKey } from './support/nfe';

describe('Anúncios do vendedor (e2e)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let app: INestApplication;

  beforeEach(async () => {
    t = await createTestApp();
    app = t.app;
  });
  afterEach(async () => {
    await app.close();
  });

  const criar = async (headers: Record<string, string>, over = {}) =>
    t.http().post('/seller/listings').set(headers).send(watchBody(over));

  it('vendedor aprovado cria relógio como rascunho, com slug e ficha', async () => {
    const s = t.addSeller();
    const res = await criar(s.headers);
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('DRAFT');
    expect(res.body.slug).toMatch(/^relogio-classico-onix-[a-f0-9]{6}$/);
    expect(res.body.watchSpec.movement).toBe('Automático');
    expect(res.body.priceCents).toBe(450000);
  });

  it('loja pendente recebe 403 e cliente recebe 403', async () => {
    const pend = t.addSeller('PENDING');
    expect((await criar(pend.headers)).status).toBe(403);
    t.prisma.users.push({
      id: 'c-1',
      name: 'Cliente',
      email: 'c@e.com',
      role: 'CUSTOMER',
      passwordHash: 'x',
    });
    const cliente = t.auth('c-1', 'CUSTOMER');
    expect((await criar(cliente)).status).toBe(403);
  });

  it('valida preço, ficha obrigatória e chave de NF-e', async () => {
    const s = t.addSeller();
    expect((await criar(s.headers, { priceCents: 0 })).status).toBe(400);
    expect((await criar(s.headers, { watch: undefined })).status).toBe(400);
    const r = await criar(s.headers, { invoiceKey: '123' });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('chave da NF-e');
    const ok = await criar(s.headers, { invoiceKey: validNfeKey() });
    expect(ok.status).toBe(201);
  });

  it('outro vendedor não enxerga nem altera o anúncio (404)', async () => {
    const a = t.addSeller();
    const b = t.addSeller();
    const { body } = await criar(a.headers);
    expect(
      (await t.http().get(`/seller/listings/${body.id}`).set(b.headers)).status,
    ).toBe(404);
    expect(
      (
        await t
          .http()
          .patch(`/seller/listings/${body.id}`)
          .set(b.headers)
          .send({ title: 'Outro título' })
      ).status,
    ).toBe(404);
    const lista = await t.http().get('/seller/listings').set(b.headers);
    expect(lista.body).toEqual([]);
  });

  it('envio sem pendências resolvidas devolve a lista de pendências', async () => {
    const s = t.addSeller();
    const { body } = await criar(s.headers, { originalityDeclared: false });
    const res = await t
      .http()
      .post(`/seller/listings/${body.id}/submit`)
      .set(s.headers);
    expect(res.status).toBe(400);
    expect(res.body.message).toEqual(
      expect.arrayContaining([
        'Aceite a declaração de originalidade',
        'Envie ao menos 1 foto pública do produto',
      ]),
    );
  });

  it('fluxo completo: fotos + envio vai para análise', async () => {
    const s = t.addSeller();
    const { body } = await criar(s.headers);
    const foto = (purpose: string, n: number) =>
      t
        .http()
        .post(`/seller/listings/${body.id}/photos`)
        .set(s.headers)
        .send({ storageKey: `${body.id}/${purpose}-${n}.jpg`, purpose });
    expect((await foto('PUBLIC', 1)).status).toBe(201);
    for (let i = 1; i <= 3; i++)
      expect((await foto('PROOF', i)).status).toBe(201);
    const res = await t
      .http()
      .post(`/seller/listings/${body.id}/submit`)
      .set(s.headers);
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('IN_REVIEW');
    // em análise não aceita edição
    const edit = await t
      .http()
      .patch(`/seller/listings/${body.id}`)
      .set(s.headers)
      .send({ title: 'Novo título' });
    expect(edit.status).toBe(409);
  });

  it('rejeita chave de storage fora da pasta do anúncio', async () => {
    const s = t.addSeller();
    const { body } = await criar(s.headers);
    const res = await t
      .http()
      .post(`/seller/listings/${body.id}/photos`)
      .set(s.headers)
      .send({ storageKey: 'outro/../x.jpg', purpose: 'PUBLIC' });
    expect(res.status).toBe(400);
  });

  it('rejeita chave de storage com caracteres fora do padrão', async () => {
    const s = t.addSeller();
    const { body } = await criar(s.headers);
    for (const storageKey of [`${body.id}/foto 1.jpg`, `${body.id}/a\\b.jpg`])
      expect(
        (
          await t
            .http()
            .post(`/seller/listings/${body.id}/photos`)
            .set(s.headers)
            .send({ storageKey, purpose: 'PUBLIC' })
        ).status,
      ).toBe(400);
  });

  it('vendedor não consegue definir status nem selo (mass assignment)', async () => {
    const s = t.addSeller();
    expect((await criar(s.headers, { status: 'ACTIVE' })).status).toBe(400);
    expect((await criar(s.headers, { verifiedOriginal: true })).status).toBe(
      400,
    );
    const { body } = await criar(s.headers);
    const res = await t
      .http()
      .patch(`/seller/listings/${body.id}`)
      .set(s.headers)
      .send({ verifiedOriginal: true, sellerId: 'outro' });
    expect(res.status).toBe(400);
  });

  it('editar anúncio ativo volta para rascunho e tira o selo', async () => {
    const s = t.addSeller();
    const { body } = await criar(s.headers);
    const row = t.prisma.listings.find((l: any) => l.id === body.id);
    row.status = 'ACTIVE';
    row.verifiedOriginal = true;
    const res = await t
      .http()
      .patch(`/seller/listings/${body.id}`)
      .set(s.headers)
      .send({ priceCents: 500000, watch: watchBody().watch });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DRAFT');
    expect(res.body.verifiedOriginal).toBe(false);
    expect(res.body.priceCents).toBe(500000);
  });

  it('só exclui rascunho ou rejeitado', async () => {
    const s = t.addSeller();
    const { body } = await criar(s.headers);
    t.prisma.listings.find((l: any) => l.id === body.id).status = 'ACTIVE';
    expect(
      (await t.http().delete(`/seller/listings/${body.id}`).set(s.headers))
        .status,
    ).toBe(409);
    t.prisma.listings.find((l: any) => l.id === body.id).status = 'DRAFT';
    expect(
      (await t.http().delete(`/seller/listings/${body.id}`).set(s.headers))
        .status,
    ).toBe(200);
    expect(
      (await t.http().get(`/seller/listings/${body.id}`).set(s.headers)).status,
    ).toBe(404);
  });

  it('anúncio que já teve pedido não pode ser excluído (409)', async () => {
    const s = t.addSeller();
    const { body } = await criar(s.headers);
    t.prisma.orderItems.push({
      id: 'oi-1',
      orderId: 'o-1',
      listingId: body.id,
    });
    const res = await t
      .http()
      .delete(`/seller/listings/${body.id}`)
      .set(s.headers);
    expect(res.status).toBe(409);
  });
});
