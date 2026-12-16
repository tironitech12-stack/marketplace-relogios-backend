import { createTestApp, watchBody } from './support/app';

describe('Jornada de publicação de um relógio (e2e)', () => {
  it('percorre vendedor, fotos, revisão, vitrine, detalhe e sacola sem expor provas', async () => {
    const t = await createTestApp();
    try {
      const seller = t.addSeller();
      const admin = t.admin();
      const buyer = t.addCustomer();
      const draft = await t.http().post('/seller/listings').set(seller.headers).send(watchBody());
      expect(draft.status).toBe(201);
      const id = draft.body.id as string;
      const slug = draft.body.slug as string;
      expect((await t.http().get('/listings')).body.total).toBe(0);

      async function photo(purpose: 'PUBLIC' | 'PROOF') {
        const ticket = await t.http().post(`/seller/listings/${id}/photos/upload-url`)
          .set(seller.headers).send({ purpose, contentType: 'image/jpeg' });
        expect(ticket.status).toBe(201);
        const key = ticket.body.storageKey as string;
        const registered = await t.http().post(`/seller/listings/${id}/photos`)
          .set(seller.headers).send({ purpose, storageKey: key });
        expect(registered.status).toBe(201);
        return key;
      }
      const publicKey = await photo('PUBLIC');
      const proofKeys = await Promise.all([photo('PROOF'), photo('PROOF'), photo('PROOF')]);
      expect((await t.http().get('/listings')).body.total).toBe(0);

      const submitted = await t.http().post(`/seller/listings/${id}/submit`).set(seller.headers);
      expect(submitted.status).toBe(201);
      expect(submitted.body.status).toBe('IN_REVIEW');
      const review = await t.http().get(`/admin/listings/${id}`).set(admin.headers);
      expect(review.status).toBe(200);
      expect(review.body.serialNumber).toBe('SN-998877');
      expect(review.body.photos.filter((p: { purpose: string }) => p.purpose === 'PROOF')).toHaveLength(3);
      expect((await t.http().get('/listings')).body.total).toBe(0);

      const approved = await t.http().post(`/admin/listings/${id}/approve`).set(admin.headers);
      expect(approved.status).toBe(201);
      expect(approved.body.status).toBe('ACTIVE');
      const page = await t.http().get('/listings?kind=WATCH');
      expect(page.status).toBe(200);
      expect(page.body.total).toBe(1);
      const listing = await t.http().get(`/listings/${slug}`);
      expect(listing.status).toBe(200);
      expect(listing.body.photos).toHaveLength(1);
      expect(listing.body.photos[0].url).toContain(publicKey);
      for (const proofKey of proofKeys) expect(JSON.stringify(listing.body)).not.toContain(proofKey);
      expect(JSON.stringify(listing.body)).not.toContain('SN-998877');

      const cart = await t.http().post('/cart/items').set(buyer.headers)
        .send({ listingId: id, quantity: 1 });
      expect(cart.status).toBe(201);
      expect(cart.body.groups[0].items[0].listingId).toBe(id);
      for (const proofKey of proofKeys) expect(JSON.stringify(cart.body)).not.toContain(proofKey);
    } finally {
      await t.app.close();
    }
  });
});
