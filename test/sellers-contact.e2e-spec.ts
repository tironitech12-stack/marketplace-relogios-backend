import { createTestApp, CONTACT, watchBody } from './support/app';

const body = { ...CONTACT, phone: '(11) 98765-4321', zipCode: '01310-100' };

describe('Contato da loja (e2e)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(async () => {
    await t.app.close();
  });
  const put = (h: Record<string, string>, b: object) =>
    t.http().put('/sellers/me/contact').set(h).send(b);

  it('vendedor (mesmo pendente) salva o contato normalizado e o vê em /sellers/me', async () => {
    const s = t.addSeller('PENDING', '12345678000190', false);
    const res = await put(s.headers, body);
    expect(res.status).toBe(200);
    const me = await t.http().get('/sellers/me').set(s.headers);
    expect(me.body).toMatchObject({
      phone: '11987654321',
      zipCode: '01310100',
      city: 'São Paulo',
      state: 'SP',
    });
  });

  it('valida telefone, CEP, UF e campos obrigatórios', async () => {
    const s = t.addSeller('PENDING', '12345678000190', false);
    for (const bad of [
      { phone: 'abc' },
      { phone: '123' },
      { zipCode: '123' },
      { state: 'XX' },
      { city: '' },
      { street: undefined },
    ])
      expect((await put(s.headers, { ...body, ...bad })).status).toBe(400);
  });

  it('cliente não altera contato de loja (403)', async () => {
    t.prisma.users.push({
      id: 'c-1',
      name: 'C',
      email: 'c@e.com',
      role: 'CUSTOMER',
      passwordHash: 'x',
    });
    expect((await put(t.auth('c-1', 'CUSTOMER'), body)).status).toBe(403);
  });

  it('admin vê o contato na lista de vendedores', async () => {
    t.addSeller('PENDING');
    const adm = t.admin();
    const res = await t.http().get('/admin/sellers').set(adm.headers);
    expect(res.body[0]).toMatchObject({
      phone: '11987654321',
      city: 'São Paulo',
    });
  });

  it('não dá para enviar anúncio sem contato completo da loja', async () => {
    const s = t.addSeller('APPROVED', '12345678000190', false);
    const { body: l } = await t
      .http()
      .post('/seller/listings')
      .set(s.headers)
      .send(watchBody());
    const res = await t
      .http()
      .post(`/seller/listings/${l.id}/submit`)
      .set(s.headers);
    expect(res.status).toBe(400);
    expect(res.body.message).toContain(
      'Complete o endereço e o telefone da sua loja',
    );
  });
});
