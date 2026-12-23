import { createTestApp } from './support/app';
import { OrdersService } from '../src/orders/orders.service';

const address = { recipientName: 'Maria Silva', phone: '11988887777', zipCode: '01310100', street: 'Rua das Flores', streetNumber: '55', district: 'Centro', city: 'São Paulo', state: 'SP' };

describe('Ocorrências de entrega (e2e)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  beforeEach(async () => { t = await createTestApp(); });
  afterEach(async () => { await t.app.close(); });

  it('comprador abre, loja responde, admin acompanha e encerra; comprador pode reabrir', async () => {
    const seller = t.addSeller('APPROVED', '12345678901');
    const otherSeller = t.addSeller('APPROVED', '98765432100');
    const buyer = t.addCustomer();
    const otherBuyer = t.addCustomer();
    const admin = t.admin();
    const listingId = t.addListing(seller.profileId);
    await t.http().post('/cart/items').set(buyer.headers).send({ listingId, quantity: 1 });
    const order = await t.http().post('/orders').set(buyer.headers).send(address);
    const orderId = order.body.orders[0].id;
    const openUrl = `/buyer/delivery-issues/orders/${orderId}`;
    const body = { body: 'Meu pedido não chegou no prazo informado.' };
    expect((await t.http().post(openUrl).set(buyer.headers).send(body)).status).toBe(409);
    await t.app.get(OrdersService, { strict: false }).markPaid(orderId);
    expect((await t.http().post(openUrl).set(buyer.headers).send(body)).status).toBe(409);
    await t.http().post(`/seller/orders/${orderId}/ship`).set(seller.headers).send({ trackingCode: 'BR123456789' });
    expect((await t.http().post(openUrl).set(otherBuyer.headers).send(body)).status).toBe(404);
    const opened = await t.http().post(openUrl).set(buyer.headers).send(body);
    expect(opened.status).toBe(201);
    expect(opened.body).toMatchObject({ status: 'WAITING_SELLER', messages: [{ authorRole: 'CUSTOMER', body: body.body }] });
    const id = opened.body.id;
    expect((await t.http().post(openUrl).set(buyer.headers).send(body)).status).toBe(409);
    expect((await t.http().get('/buyer/delivery-issues').set(otherBuyer.headers)).body).toHaveLength(0);
    expect((await t.http().get('/seller/delivery-issues').set(otherSeller.headers)).body).toHaveLength(0);
    expect((await t.http().post(`/seller/delivery-issues/${id}/messages`).set(otherSeller.headers).send(body)).status).toBe(404);
    const reply = await t.http().post(`/seller/delivery-issues/${id}/messages`).set(seller.headers).send({ body: 'Já acionamos a transportadora e vamos atualizar o rastreio.' });
    expect(reply.body).toMatchObject({ status: 'WAITING_BUYER' });
    expect((await t.http().get('/admin/delivery-issues').set(admin.headers)).body).toHaveLength(1);
    const resolved = await t.http().post(`/admin/delivery-issues/${id}/resolve`).set(admin.headers).send({ body: 'A loja confirmou a entrega e encerramos o acompanhamento.' });
    expect(resolved.body).toMatchObject({ status: 'RESOLVED' });
    expect((await t.http().post(`/seller/delivery-issues/${id}/messages`).set(seller.headers).send(body)).status).toBe(409);
    const reopened = await t.http().post(`/buyer/delivery-issues/${id}/messages`).set(buyer.headers).send({ body: 'Ainda não recebi o pacote. Reabram, por favor.' });
    expect(reopened.body).toMatchObject({ status: 'WAITING_SELLER', resolvedAt: null });
    expect(reopened.body.messages).toHaveLength(4);
  });
});
