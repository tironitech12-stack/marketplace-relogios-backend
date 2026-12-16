import { createTestApp } from './support/app';

describe('Cupons (e2e)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  beforeEach(async () => { t = await createTestApp(); });
  afterEach(async () => { await t.app.close(); });

  it('admin cria e pausa cupom; cliente valida apenas enquanto ativo', async () => {
    const admin = t.admin();
    const customer = t.addCustomer();
    await t.http().get('/admin/coupons').set(customer.headers).expect(403);
    const created = await t.http().post('/admin/coupons').set(admin.headers).send({ code: ' aurel10 ', percentOff: 10, maxUses: 3, expiresAt: new Date(Date.now() + 86_400_000).toISOString() }).expect(201);
    expect(created.body).toMatchObject({ code: 'AUREL10', percentOff: 10, maxUses: 3, usedCount: 0, active: true });
    await t.http().post('/admin/coupons').set(admin.headers).send({ code: 'AUREL10', percentOff: 10, maxUses: 3, expiresAt: new Date(Date.now() + 86_400_000).toISOString() }).expect(409);
    const validation = await t.http().post('/coupons/validate').set(customer.headers).send({ code: 'aurel10' }).expect(201);
    expect(validation.body.remainingUses).toBe(3);
    await t.http().patch(`/admin/coupons/${created.body.id}`).set(admin.headers).send({ active: false }).expect(200);
    await t.http().post('/coupons/validate').set(customer.headers).send({ code: 'AUREL10' }).expect(400);
  });
});
