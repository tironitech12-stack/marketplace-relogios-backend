/* eslint-disable @typescript-eslint/no-explicit-any */
import { CONTACT, createTestApp } from './support/app';
import { OrdersService } from '../src/orders/orders.service';

const endereco = {
  recipientName: 'Maria Silva',
  phone: '(11) 98888-7777',
  zipCode: '01310-100',
  street: 'Rua das Flores',
  streetNumber: '55',
  complement: 'Apto 3',
  district: 'Centro',
  city: 'Campinas',
  state: 'sp',
};

describe('Checkout e reserva de estoque (e2e)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let orders: OrdersService;
  let lojaA: ReturnType<typeof t.addSeller>;
  let lojaB: ReturnType<typeof t.addSeller>;
  let cli: ReturnType<typeof t.addCustomer>;

  beforeEach(async () => {
    t = await createTestApp();
    orders = t.app.get(OrdersService, { strict: false });
    lojaA = t.addSeller();
    lojaB = t.addSeller();
    cli = t.addCustomer();
  });
  afterEach(async () => {
    await t.app.close();
  });

  const addCart = (listingId: string, quantity = 1, h = cli.headers) =>
    t.http().post('/cart/items').set(h).send({ listingId, quantity });
  const checkout = (h = cli.headers, body: object = endereco) =>
    t.http().post('/orders').set(h).send(body);
  const stock = (id: string) =>
    t.prisma.listings.find((l: any) => l.id === id).stock;

  it('cota a faixa do vendedor e grava o mesmo frete e prazo no pedido', async () => {
    const listingId = t.addListing(lojaA.profileId, { priceCents: 10000, shippingCents: 900 });
    expect((await t.http().post('/seller/shipping-zones').set(lojaA.headers).send({
      cepStart: '01000000', cepEnd: '01999999', priceCents: 1500, minDays: 2, maxDays: 5,
    })).status).toBe(201);
    await addCart(listingId);
    const quote = await t.http().post('/shipping/quote').set(cli.headers).send({ zipCode: '01310-100' });
    expect(quote.status).toBe(201);
    expect(quote.body).toMatchObject({ available: true, shippingCents: 1500, groups: [{ minDays: 2, maxDays: 5 }] });
    const wrong = await checkout(cli.headers, { ...endereco, shippingQuoteCents: 900 });
    expect(wrong.status).toBe(409);
    const created = await checkout(cli.headers, { ...endereco, shippingQuoteCents: 1500, expectedTotalCents: 11500 });
    expect(created.status).toBe(201);
    expect(created.body.orders[0]).toMatchObject({ shippingCents: 1500, shippingMinDays: 2, shippingMaxDays: 5, totalCents: 11500 });
    const id = created.body.orders[0].id;
    await orders.markPaid(id);
    t.prisma.profiles.find((profile: any) => profile.id === lojaA.profileId).document = '12345678909';
    const shipped = await t.http().post(`/seller/orders/${id}/ship`).set(lojaA.headers).send({ trackingCode: 'BR123456789' });
    expect(shipped.status).toBe(201);
    expect(shipped.body.estimatedDelivery).toMatchObject({ from: expect.any(String), to: expect.any(String) });
    const buyer = await t.http().get(`/orders/${id}`).set(cli.headers);
    expect(buyer.body).toMatchObject({ trackingCode: 'BR123456789', estimatedDelivery: shipped.body.estimatedDelivery });
  });

  it('carrinho vazio ou endereço inválido dá 400; vendedor dá 403', async () => {
    expect((await checkout()).status).toBe(400);
    const a = t.addListing(lojaA.profileId);
    await addCart(a);
    for (const bad of [
      { zipCode: '1' },
      { state: 'XX' },
      { recipientName: '' },
      { phone: 'abc' },
    ])
      expect(
        (await checkout(cli.headers, { ...endereco, ...bad })).status,
      ).toBe(400);
    expect((await checkout(lojaA.headers)).status).toBe(403);
    expect(stock(a)).toBe(1);
  });

  it('cria um pedido por loja, com snapshot, comissão, estoque baixado e carrinho limpo', async () => {
    const a1 = t.addListing(lojaA.profileId, {
      stock: 3,
      priceCents: 100001,
      shippingCents: 2000,
    });
    const b1 = t.addListing(lojaB.profileId, {
      priceCents: 50000,
      shippingCents: 1500,
    });
    await addCart(a1, 2);
    await addCart(b1, 1);
    const res = await checkout();
    expect(res.status).toBe(201);
    expect(res.body.orders).toHaveLength(2);
    const oa = res.body.orders.find(
      (o: any) => o.seller.id === lojaA.profileId,
    );
    expect(oa).toMatchObject({
      status: 'PENDING_PAYMENT',
      subtotalCents: 200002,
      shippingCents: 2000,
      totalCents: 202002,
      commissionBps: 1200,
      commissionCents: 24000, // floor(200002 * 12%)
      sellerNetCents: 202002 - 24000,
      recipientName: 'Maria Silva',
      phone: '11988887777',
      zipCode: '01310100',
      state: 'SP',
    });
    expect(oa.items[0]).toMatchObject({
      listingId: a1,
      quantity: 2,
      unitPriceCents: 100001,
      title: expect.any(String),
    });
    const exp = new Date(oa.expiresAt).getTime() - Date.now();
    expect(exp).toBeGreaterThan(29 * 60_000);
    expect(exp).toBeLessThanOrEqual(30 * 60_000);
    expect(stock(a1)).toBe(1);
    expect(stock(b1)).toBe(0);
    expect((await t.http().get('/cart').set(cli.headers)).body.groups).toEqual(
      [],
    );
  });

  it('aplica cupom percentual, respeita limite e devolve uso ao cancelar pedido pendente', async () => {
    const a = t.addListing(lojaA.profileId, { priceCents: 10000, shippingCents: 1000, stock: 2 });
    await t.prisma.coupon.create({ data: { code: 'AUREL10', percentOff: 10, maxUses: 1, expiresAt: new Date(Date.now() + 86_400_000) } });
    await addCart(a);
    const first = await checkout(cli.headers, { ...endereco, couponCode: 'aurel10' });
    expect(first.status).toBe(201);
    expect(first.body.orders[0]).toMatchObject({ couponCode: 'AUREL10', discountCents: 1000, totalCents: 10000, commissionCents: 1080 });
    expect(t.prisma.coupons[0].usedCount).toBe(1);
    await addCart(a);
    expect((await checkout(cli.headers, { ...endereco, couponCode: 'AUREL10' })).status).toBe(400);
    expect(stock(a)).toBe(1);
    await t.http().post(`/orders/${first.body.orders[0].id}/cancel`).set(cli.headers).expect(201);
    expect(t.prisma.coupons[0].usedCount).toBe(0);
  });

  it('item indisponível: 409, nada é baixado e o carrinho fica intacto (tudo ou nada)', async () => {
    const a = t.addListing(lojaA.profileId, { stock: 2 });
    const b = t.addListing(lojaB.profileId, { stock: 2 });
    await addCart(a, 1);
    await addCart(b, 2);
    t.prisma.listings.find((l: any) => l.id === b).stock = 1; // alguém levou uma unidade
    const res = await checkout();
    expect(res.status).toBe(409);
    expect(stock(a)).toBe(2);
    expect(stock(b)).toBe(1);
    expect(t.prisma.orders).toHaveLength(0);
    expect(
      (await t.http().get('/cart').set(cli.headers)).body.groups,
    ).toHaveLength(2);
  });

  it('duas compras simultâneas da última unidade: só uma vence, estoque nunca fica negativo', async () => {
    const a = t.addListing(lojaA.profileId, { stock: 1 });
    const outro = t.addCustomer();
    await addCart(a, 1);
    await addCart(a, 1, outro.headers);
    const [r1, r2] = await Promise.all([
      checkout(cli.headers),
      checkout(outro.headers),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    expect(stock(a)).toBe(0);
    expect(t.prisma.orders).toHaveLength(1);
  });

  it('pedido sem pagamento em 30 min expira, devolve o estoque e não repete', async () => {
    const a = t.addListing(lojaA.profileId, { stock: 1 });
    await addCart(a);
    const { body } = await checkout();
    const id = body.orders[0].id;
    expect(await orders.expireUnpaid(new Date(Date.now() + 29 * 60_000))).toBe(
      0,
    );
    expect(stock(a)).toBe(0);
    expect(await orders.expireUnpaid(new Date(Date.now() + 31 * 60_000))).toBe(
      1,
    );
    expect(stock(a)).toBe(1);
    expect(t.prisma.orders[0]).toMatchObject({ id, status: 'CANCELLED' });
    expect(await orders.expireUnpaid(new Date(Date.now() + 60 * 60_000))).toBe(
      0,
    );
    expect(stock(a)).toBe(1);
  });

  it('pedido pago não expira; pagar depois de expirar é recusado', async () => {
    const a = t.addListing(lojaA.profileId, { stock: 2 });
    const b = t.addListing(lojaB.profileId, { stock: 2 });
    await addCart(a);
    await addCart(b);
    const { body } = await checkout();
    const [oa, ob] = body.orders;
    await orders.markPaid(oa.id);
    await orders.expireUnpaid(new Date(Date.now() + 40 * 60_000));
    const rows = t.prisma.orders;
    expect(rows.find((o: any) => o.id === oa.id).status).toBe('PAID');
    expect(rows.find((o: any) => o.id === ob.id).status).toBe('CANCELLED');
    await expect(orders.markPaid(ob.id)).rejects.toThrow();
  });

  it('cliente cancela pedido não pago (estoque volta); pago não cancela; alheio é 404', async () => {
    const a = t.addListing(lojaA.profileId, { stock: 1 });
    const b = t.addListing(lojaB.profileId, { stock: 1 });
    await addCart(a);
    await addCart(b);
    const { body } = await checkout();
    const [o1, o2] = body.orders;
    const outro = t.addCustomer();
    expect(
      (await t.http().post(`/orders/${o1.id}/cancel`).set(outro.headers))
        .status,
    ).toBe(404);
    const c = await t.http().post(`/orders/${o1.id}/cancel`).set(cli.headers);
    expect(c.status).toBe(201);
    expect(c.body.status).toBe('CANCELLED');
    expect(stock(o1.items[0].listingId)).toBe(1);
    await orders.markPaid(o2.id);
    expect(
      (await t.http().post(`/orders/${o2.id}/cancel`).set(cli.headers)).status,
    ).toBe(409);
    expect(
      (await t.http().post(`/orders/${o1.id}/cancel`).set(cli.headers)).status,
    ).toBe(409);
  });

  it('cliente lista e vê só os próprios pedidos', async () => {
    const a = t.addListing(lojaA.profileId, { stock: 2 });
    const outro = t.addCustomer();
    await addCart(a);
    await addCart(a, 1, outro.headers);
    const { body } = await checkout();
    await checkout(outro.headers);
    const lista = await t.http().get('/orders').set(cli.headers);
    expect(lista.body).toHaveLength(1);
    expect(
      (await t.http().get(`/orders/${body.orders[0].id}`).set(cli.headers))
        .status,
    ).toBe(200);
    expect(
      (await t.http().get(`/orders/${body.orders[0].id}`).set(outro.headers))
        .status,
    ).toBe(404);
    void CONTACT;
  });
});
