/* eslint-disable @typescript-eslint/no-explicit-any */
import { createTestApp, watchBody } from './support/app';

describe('Upload e leitura de fotos (e2e)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let s: ReturnType<typeof t.addSeller>;
  let id: string;

  beforeEach(async () => {
    t = await createTestApp();
    s = t.addSeller();
    const res = await t
      .http()
      .post('/seller/listings')
      .set(s.headers)
      .send(watchBody());
    id = res.body.id;
  });
  afterEach(async () => {
    await t.app.close();
  });

  const ticket = (body: object, h = s.headers) =>
    t.http().post(`/seller/listings/${id}/photos/upload-url`).set(h).send(body);
  const register = (storageKey: string, purpose = 'PUBLIC') =>
    t
      .http()
      .post(`/seller/listings/${id}/photos`)
      .set(s.headers)
      .send({ storageKey, purpose });

  it('gera chave dentro da pasta do anúncio e o bucket certo para cada propósito', async () => {
    const pub = await ticket({ purpose: 'PUBLIC', contentType: 'image/jpeg' });
    expect(pub.status).toBe(201);
    expect(pub.body.storageKey).toMatch(
      new RegExp(`^${id}/[0-9a-f-]{36}\\.jpg$`),
    );
    expect(pub.body).toMatchObject({
      bucket: 'pub',
      maxBytes: 5 * 1024 * 1024,
      expiresInSeconds: 7200,
    });
    expect(pub.body.uploadUrl).toContain(pub.body.storageKey);
    const proof = await ticket({ purpose: 'PROOF', contentType: 'image/png' });
    expect(proof.body.bucket).toBe('priv');
    expect(proof.body.storageKey).toMatch(/\.png$/);
  });

  it('recusa tipo de arquivo e propósito inválidos', async () => {
    for (const bad of [
      { purpose: 'PUBLIC', contentType: 'image/gif' },
      { purpose: 'PUBLIC', contentType: 'application/pdf' },
      { purpose: 'OUTRO', contentType: 'image/jpeg' },
      { contentType: 'image/jpeg' },
    ])
      expect((await ticket(bad)).status).toBe(400);
  });

  it('não emite ticket para anúncio de outro vendedor (404) nem em análise (409)', async () => {
    const outro = t.addSeller();
    expect(
      (
        await ticket(
          { purpose: 'PUBLIC', contentType: 'image/jpeg' },
          outro.headers,
        )
      ).status,
    ).toBe(404);
    t.prisma.listings.find((l: any) => l.id === id).status = 'IN_REVIEW';
    expect(
      (await ticket({ purpose: 'PUBLIC', contentType: 'image/jpeg' })).status,
    ).toBe(409);
  });

  it('respeita o limite de fotos públicas', async () => {
    for (let i = 0; i < 8; i++)
      expect((await register(`${id}/p${i}.jpg`)).status).toBe(201);
    expect(
      (await ticket({ purpose: 'PUBLIC', contentType: 'image/jpeg' })).status,
    ).toBe(400);
    expect((await register(`${id}/p9.jpg`)).status).toBe(400);
  });

  it('sem Storage configurado as rotas de foto respondem 503', async () => {
    t.storage.configured = false;
    expect(
      (await ticket({ purpose: 'PUBLIC', contentType: 'image/jpeg' })).status,
    ).toBe(503);
    expect((await register(`${id}/a.jpg`)).status).toBe(503);
  });

  it('só registra arquivo que existe, com tipo e tamanho válidos', async () => {
    t.storage.missing.add(`pub/${id}/nao-enviou.jpg`);
    expect((await register(`${id}/nao-enviou.jpg`)).status).toBe(400);
    t.storage.info.set(`pub/${id}/grande.jpg`, {
      size: 6 * 1024 * 1024,
      contentType: 'image/jpeg',
    });
    expect((await register(`${id}/grande.jpg`)).status).toBe(400);
    t.storage.info.set(`pub/${id}/falso.jpg`, {
      size: 100,
      contentType: 'application/pdf',
    });
    expect((await register(`${id}/falso.jpg`)).status).toBe(400);
    expect(t.storage.removed).toEqual([
      `pub/${id}/grande.jpg`,
      `pub/${id}/falso.jpg`,
    ]);
    expect(t.prisma.photos).toHaveLength(0);
  });

  it('o mesmo arquivo não é registrado duas vezes (409)', async () => {
    expect((await register(`${id}/a.jpg`)).status).toBe(201);
    expect((await register(`${id}/a.jpg`)).status).toBe(409);
  });

  it('remove o arquivo do bucket ao excluir uma foto', async () => {
    await register(`${id}/prova.jpg`, 'PROOF');
    const photo = t.prisma.photos.find((p: any) => p.storageKey === `${id}/prova.jpg`);
    const res = await t.http().delete(`/seller/listings/${id}/photos/${photo!.id}`).set(s.headers);
    expect(res.status).toBe(200);
    expect(t.storage.removed).toEqual([`priv/${id}/prova.jpg`]);
    expect(t.prisma.photos).toHaveLength(0);
  });

  it('remove arquivos públicos e privados ao excluir o anúncio', async () => {
    await register(`${id}/pub.jpg`, 'PUBLIC');
    await register(`${id}/prova.jpg`, 'PROOF');
    const res = await t.http().delete(`/seller/listings/${id}`).set(s.headers);
    expect(res.status).toBe(200);
    expect(t.storage.removed).toEqual([`pub/${id}/pub.jpg`, `priv/${id}/prova.jpg`]);
  });

  it('preserva a exclusão no banco quando a limpeza do Storage falha', async () => {
    await register(`${id}/pub.jpg`);
    const photo = t.prisma.photos.find((p: any) => p.storageKey === `${id}/pub.jpg`);
    jest.spyOn(t.storage, 'remove').mockRejectedValueOnce(new Error('indisponível'));
    const res = await t.http().delete(`/seller/listings/${id}/photos/${photo!.id}`).set(s.headers);
    expect(res.status).toBe(200);
    expect(t.prisma.photos).toHaveLength(0);
  });

  it('vendedor e admin recebem URL pública (públicas) e assinada de 60 s (prova)', async () => {
    await register(`${id}/pub.jpg`, 'PUBLIC');
    await register(`${id}/prova.jpg`, 'PROOF');
    const mine = await t.http().get(`/seller/listings/${id}`).set(s.headers);
    const byKey = (b: any, k: string) =>
      b.photos.find((p: any) => p.storageKey === k);
    expect(byKey(mine.body, `${id}/pub.jpg`).url).toBe(
      `https://fake.storage/public/pub/${id}/pub.jpg`,
    );
    expect(byKey(mine.body, `${id}/prova.jpg`).url).toBe(
      `https://fake.storage/signed/priv/${id}/prova.jpg?ttl=60`,
    );
    const adm = t.admin();
    const det = await t.http().get(`/admin/listings/${id}`).set(adm.headers);
    expect(byKey(det.body, `${id}/prova.jpg`).url).toContain('/signed/priv/');
  });

  it('vitrine e carrinho só mostram URLs públicas, nunca a prova', async () => {
    await register(`${id}/pub.jpg`, 'PUBLIC');
    await register(`${id}/prova.jpg`, 'PROOF');
    const row = t.prisma.listings.find((l: any) => l.id === id);
    row.status = 'ACTIVE';
    const vit = await t.http().get('/listings');
    const txt = JSON.stringify(vit.body);
    expect(vit.body.items[0].photos[0].url).toBe(
      `https://fake.storage/public/pub/${id}/pub.jpg`,
    );
    expect(txt).not.toContain('prova.jpg');
    expect(txt).not.toContain('signed');
    const c = t.addCustomer();
    await t
      .http()
      .post('/cart/items')
      .set(c.headers)
      .send({ listingId: id, quantity: 1 });
    const cart = await t.http().get('/cart').set(c.headers);
    expect(cart.body.groups[0].items[0].photos[0].url).toContain(
      '/public/pub/',
    );
    expect(JSON.stringify(cart.body)).not.toContain('prova.jpg');
  });

  it('vendedor pode copiar conscientemente uma prova para a vitrine antes da revisão', async () => {
    await register(`${id}/privada.jpg`, 'PROOF');
    const source = t.prisma.photos.find((p: any) => p.storageKey === `${id}/privada.jpg`);
    const copied = await t.http().post(`/seller/listings/${id}/photos/${source.id}/copy-to-public`).set(s.headers);
    expect(copied.status).toBe(201);
    expect(copied.body.photos.filter((p: any) => p.purpose === 'PUBLIC')).toHaveLength(1);
    expect(t.storage.copied[0]).toContain(`priv/${id}/privada.jpg -> pub/${id}/public-from-`);
    expect((await t.http().post(`/seller/listings/${id}/photos/${source.id}/copy-to-public`).set(s.headers)).status).toBe(409);
    const other = t.addSeller();
    expect((await t.http().post(`/seller/listings/${id}/photos/${source.id}/copy-to-public`).set(other.headers)).status).toBe(404);
  });

  it('sem Storage configurado a leitura continua, com url nula', async () => {
    await register(`${id}/pub.jpg`, 'PUBLIC');
    t.storage.configured = false;
    const mine = await t.http().get(`/seller/listings/${id}`).set(s.headers);
    expect(mine.status).toBe(200);
    expect(mine.body.photos[0].url).toBeNull();
  });
});
