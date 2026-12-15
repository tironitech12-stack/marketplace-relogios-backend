/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomUUID } from 'crypto';
import { createTestApp } from './support/app';

describe('Carrinho (e2e)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let loja: ReturnType<typeof t.addSeller>;
  let cli: ReturnType<typeof t.addCustomer>;

  beforeEach(async () => {
    t = await createTestApp();
    loja = t.addSeller();
    cli = t.addCustomer();
  });
  afterEach(async () => {
    await t.app.close();
  });

  const add = (listingId: string, quantity = 1, h = cli.headers) =>
    t.http().post('/cart/items').set(h).send({ listingId, quantity });
  const cart = (h = cli.headers) => t.http().get('/cart').set(h);

  it('exige login de cliente (401 sem token, 403 para vendedor)', async () => {
    expect((await t.http().get('/cart')).status).toBe(401);
    expect((await cart(loja.headers)).status).toBe(403);
  });

  it('adiciona item e devolve o carrinho agrupado por loja com totais', async () => {
    const a = t.addListing(loja.profileId, { stock: 3 });
    const outra = t.addSeller();
    const b = t.addListing(outra.profileId, {
      priceCents: 50000,
      shippingCents: 1500,
    });
    await add(a, 2);
    const res = await add(b, 1);
    expect(res.status).toBe(201);
    const grupos = res.body.groups;
    expect(grupos).toHaveLength(2);
    const g1 = grupos.find((g: any) => g.seller.id === loja.profileId);
    expect(g1).toMatchObject({
      subtotalCents: 200000,
      shippingCents: 2000,
      totalCents: 202000,
    });
    expect(g1.items[0]).toMatchObject({
      listingId: a,
      quantity: 2,
      available: true,
    });
    expect(res.body.totalCents).toBe(202000 + 51500);
  });

  it('somar o mesmo anúncio respeita o estoque (409) e quantidade inválida dá 400', async () => {
    const a = t.addListing(loja.profileId, { stock: 2 });
    expect((await add(a, 1)).status).toBe(201);
    expect((await add(a, 1)).status).toBe(201);
    expect((await add(a, 1)).status).toBe(409);
    expect((await add(a, 0)).status).toBe(400);
    expect((await add(a, 11)).status).toBe(400);
    expect((await cart()).body.groups[0].items[0].quantity).toBe(2);
  });

  it('anúncio inexistente, inativo, sem estoque ou de loja suspensa dá 404', async () => {
    const rascunho = t.addListing(loja.profileId, { status: 'DRAFT' });
    const zerado = t.addListing(loja.profileId, { stock: 0 });
    const susp = t.addSeller('REJECTED');
    const deSusp = t.addListing(susp.profileId);
    for (const id of [randomUUID(), rascunho, zerado, deSusp])
      expect((await add(id)).status).toBe(404);
  });

  it('altera quantidade, remove item e limpa o carrinho', async () => {
    const a = t.addListing(loja.profileId, { stock: 5 });
    const b = t.addListing(loja.profileId, { stock: 5 });
    await add(a, 1);
    await add(b, 1);
    const p = await t
      .http()
      .patch(`/cart/items/${a}`)
      .set(cli.headers)
      .send({ quantity: 4 });
    expect(p.status).toBe(200);
    expect(
      p.body.groups[0].items.find((i: any) => i.listingId === a).quantity,
    ).toBe(4);
    expect(
      (
        await t
          .http()
          .patch(`/cart/items/${a}`)
          .set(cli.headers)
          .send({ quantity: 6 })
      ).status,
    ).toBe(409);
    const d = await t.http().delete(`/cart/items/${b}`).set(cli.headers);
    expect(d.body.groups[0].items).toHaveLength(1);
    expect(
      (await t.http().delete(`/cart/items/${randomUUID()}`).set(cli.headers))
        .status,
    ).toBe(404);
    const vazio = await t.http().delete('/cart').set(cli.headers);
    expect(vazio.body).toMatchObject({ groups: [], totalCents: 0 });
  });

  it('item que ficou indisponível continua listado, marcado e fora dos totais', async () => {
    const a = t.addListing(loja.profileId, { stock: 2 });
    await add(a, 2);
    t.prisma.listings.find((l: any) => l.id === a).stock = 1;
    const res = await cart();
    const item = res.body.groups[0].items[0];
    expect(item.available).toBe(false);
    expect(res.body.groups[0].subtotalCents).toBe(0);
    expect(res.body.totalCents).toBe(0);
  });

  it('cada cliente tem o próprio carrinho', async () => {
    const a = t.addListing(loja.profileId, { stock: 2 });
    const outro = t.addCustomer();
    await add(a, 1);
    expect((await cart(outro.headers)).body.groups).toEqual([]);
  });
});
