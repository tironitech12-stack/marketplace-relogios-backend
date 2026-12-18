/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomUUID } from 'crypto';
import { createTestApp } from './support/app';
import { validNfeKey } from './support/nfe';
import { OrdersService } from '../src/orders/orders.service';

const endereco = {
  recipientName: 'Maria Silva',
  phone: '11988887777',
  zipCode: '01310100',
  street: 'Rua das Flores',
  streetNumber: '55',
  district: 'Centro',
  city: 'Campinas',
  state: 'SP',
};

describe('Ciclo do pedido (e2e)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let orders: OrdersService;
  let cnpj: ReturnType<typeof t.addSeller>;
  let cpf: ReturnType<typeof t.addSeller>;
  let cli: ReturnType<typeof t.addCustomer>;

  beforeEach(async () => {
    t = await createTestApp();
    orders = t.app.get(OrdersService, { strict: false });
    cnpj = t.addSeller('APPROVED', '12345678000190');
    cpf = t.addSeller('APPROVED', '12345678901');
    cli = t.addCustomer();
  });
  afterEach(async () => {
    await t.app.close();
  });

  async function novoPedido(seller = cnpj, pago = true) {
    const l = t.addListing(seller.profileId, { stock: 5 });
    await t
      .http()
      .post('/cart/items')
      .set(cli.headers)
      .send({ listingId: l, quantity: 1 });
    const res = await t.http().post('/orders').set(cli.headers).send(endereco);
    const id = res.body.orders[0].id as string;
    if (pago) await orders.markPaid(id);
    return id;
  }
  const ship = (id: string, body: object, h = cnpj.headers) =>
    t.http().post(`/seller/orders/${id}/ship`).set(h).send(body);

  it('vendedor só vê os próprios pedidos e o endereço só aparece depois do pagamento', async () => {
    const naoPago = await novoPedido(cnpj, false);
    const outro = await novoPedido(cpf);
    const lista = await t.http().get('/seller/orders').set(cnpj.headers);
    expect(lista.body.map((o: any) => o.id)).toEqual([naoPago]);
    expect(lista.body[0].street).toBeUndefined();
    expect(lista.body[0].phone).toBeUndefined();
    await orders.markPaid(naoPago);
    const det = await t
      .http()
      .get(`/seller/orders/${naoPago}`)
      .set(cnpj.headers);
    expect(det.body).toMatchObject({
      street: 'Rua das Flores',
      recipientName: 'Maria Silva',
      status: 'PAID',
    });
    expect(JSON.stringify(det.body)).not.toContain('@e.com');
    expect(
      (await t.http().get(`/seller/orders/${outro}`).set(cnpj.headers)).status,
    ).toBe(404);
    expect((await ship(outro, { trackingCode: 'BR123456789' })).status).toBe(
      404,
    );
  });

  it('loja não aprovada ou cliente não acessam rotas de pedido do vendedor (403)', async () => {
    const pend = t.addSeller('PENDING');
    expect(
      (await t.http().get('/seller/orders').set(pend.headers)).status,
    ).toBe(403);
    expect((await t.http().get('/seller/orders').set(cli.headers)).status).toBe(
      403,
    );
  });

  it('não envia pedido que não foi pago (409)', async () => {
    const id = await novoPedido(cnpj, false);
    expect(
      (
        await ship(id, {
          trackingCode: 'BR123456789',
          invoiceKey: validNfeKey(),
        })
      ).status,
    ).toBe(409);
  });

  it('loja CNPJ só envia com rastreio e chave de NF-e válida da venda', async () => {
    const id = await novoPedido();
    expect((await ship(id, {})).status).toBe(400);
    expect((await ship(id, { trackingCode: 'BR123456789' })).status).toBe(400);
    expect(
      (await ship(id, { trackingCode: 'BR123456789', invoiceKey: '123' }))
        .status,
    ).toBe(400);
    const ok = await ship(id, {
      trackingCode: 'BR123456789',
      invoiceKey: validNfeKey(),
    });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({
      status: 'SHIPPED',
      trackingCode: 'BR123456789',
      saleInvoiceKey: validNfeKey(),
    });
    expect(ok.body.shippedAt).toBeTruthy();
    expect(
      (
        await ship(id, {
          trackingCode: 'BR999999999',
          invoiceKey: validNfeKey(),
        })
      ).status,
    ).toBe(409);
    const cliente = await t.http().get(`/orders/${id}`).set(cli.headers);
    expect(cliente.body).toMatchObject({
      status: 'SHIPPED',
      trackingCode: 'BR123456789',
    });
  });

  it('loja CPF envia sem chave de NF-e (e valida a chave se vier)', async () => {
    const id = await novoPedido(cpf);
    expect(
      (
        await ship(
          id,
          { trackingCode: 'BR123456789', invoiceKey: '9' },
          cpf.headers,
        )
      ).status,
    ).toBe(400);
    const ok = await ship(id, { trackingCode: 'BR123456789' }, cpf.headers);
    expect(ok.status).toBe(201);
    expect(ok.body.saleInvoiceKey).toBeNull();
  });

  it('vendedor corrige o rastreio de um pedido enviado e comprador vê a correção', async () => {
    const id = await novoPedido(cpf);
    const url = `/seller/orders/${id}/tracking`;
    expect((await t.http().patch(url).set(cpf.headers).send({ trackingCode: 'BR999999999' })).status).toBe(409);
    await ship(id, { trackingCode: 'BR123456789' }, cpf.headers);
    expect((await t.http().patch(url).set(cpf.headers).send({ trackingCode: 'x' })).status).toBe(400);
    expect((await t.http().patch(url).set(cnpj.headers).send({ trackingCode: 'BR999999999' })).status).toBe(409);
    expect((await t.http().patch(url).set(cli.headers).send({ trackingCode: 'BR999999999' })).status).toBe(403);
    const updated = await t.http().patch(url).set(cpf.headers).send({ trackingCode: 'BR999999999' });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ status: 'SHIPPED', trackingCode: 'BR999999999' });
    expect((await t.http().get(`/orders/${id}`).set(cli.headers)).body.trackingCode).toBe('BR999999999');
    await t.http().post(`/orders/${id}/confirm-delivery`).set(cli.headers);
    expect((await t.http().patch(url).set(cpf.headers).send({ trackingCode: 'BR111111111' })).status).toBe(409);
  });

  it('cliente confirma a entrega: libera o repasse só 7 dias depois', async () => {
    const id = await novoPedido();
    const outro = t.addCustomer();
    expect(
      (await t.http().post(`/orders/${id}/confirm-delivery`).set(cli.headers))
        .status,
    ).toBe(409);
    await ship(id, { trackingCode: 'BR123456789', invoiceKey: validNfeKey() });
    expect(
      (await t.http().post(`/orders/${id}/confirm-delivery`).set(outro.headers))
        .status,
    ).toBe(404);
    const res = await t
      .http()
      .post(`/orders/${id}/confirm-delivery`)
      .set(cli.headers);
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('DELIVERED');
    const dias =
      (new Date(res.body.payoutReleaseAt).getTime() -
        new Date(res.body.deliveredAt).getTime()) /
      86_400_000;
    expect(dias).toBe(7);
    expect(
      (await t.http().post(`/orders/${id}/confirm-delivery`).set(cli.headers))
        .status,
    ).toBe(409);
  });

  it('admin acompanha todos os pedidos, filtra por status e vê comprador e loja', async () => {
    const a = await novoPedido(cnpj);
    await novoPedido(cpf, false);
    const adm = t.admin();
    const todos = await t.http().get('/admin/orders').set(adm.headers);
    expect(todos.body).toHaveLength(2);
    const pagos = await t
      .http()
      .get('/admin/orders?status=PAID')
      .set(adm.headers);
    expect(pagos.body.map((o: any) => o.id)).toEqual([a]);
    const det = await t.http().get(`/admin/orders/${a}`).set(adm.headers);
    expect(det.body.buyer).toMatchObject({
      name: 'Cliente 1',
      email: 'c1@e.com',
    });
    expect(det.body.seller).toMatchObject({
      storeName: 'Loja 1',
      document: '12345678000190',
    });
    expect(
      (await t.http().get(`/admin/orders/${randomUUID()}`).set(adm.headers))
        .status,
    ).toBe(404);
    expect(
      (await t.http().get('/admin/orders?status=XYZ').set(adm.headers)).status,
    ).toBe(400);
    expect((await t.http().get('/admin/orders').set(cli.headers)).status).toBe(
      403,
    );
  });
});
