/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomUUID } from 'crypto';

type Row = Record<string, any>;

/** Banco em memória com o mesmo formato de uso do PrismaService, só para testes. */
export function createFakePrisma() {
  const users: Row[] = [];
  const profiles: Row[] = [];
  const listings: Row[] = [];
  const watchSpecs: Row[] = [];
  const strapSpecs: Row[] = [];
  const photos: Row[] = [];
  const reviewLogs: Row[] = [];
  const carts: Row[] = [];
  const orders: Row[] = [];
  const orderItems: Row[] = [];
  const coupons: Row[] = [];
  const shippingZones: Row[] = [];
  const deliveryIssues: Row[] = [];
  const deliveryIssueMessages: Row[] = [];
  const allStores = () => [
    users,
    profiles,
    listings,
    watchSpecs,
    strapSpecs,
    photos,
    reviewLogs,
    carts,
    orders,
    orderItems,
    coupons,
    shippingZones,
    deliveryIssues,
    deliveryIssueMessages,
  ];
  /** Aplica `{ decrement }` / `{ increment }` do Prisma ou grava o valor direto. */
  const applyData = (row: Row, data: Row) => {
    for (const [k, v] of Object.entries(data)) {
      if (
        v &&
        typeof v === 'object' &&
        !(v instanceof Date) &&
        !Array.isArray(v)
      ) {
        if ('decrement' in v) row[k] = row[k] - v.decrement;
        else if ('increment' in v) row[k] = row[k] + v.increment;
        else row[k] = v;
      } else if (v !== undefined) row[k] = v;
    }
  };
  const hydrateOrder = (o: Row | undefined, include?: any) => {
    if (!o) return null;
    const out: Row = { ...o };
    if (include?.items)
      out.items = orderItems
        .filter((i) => i.orderId === o.id)
        .map((i) => ({ ...i }));
    if (include?.seller)
      out.seller = { ...(profiles.find((p) => p.id === o.sellerId) ?? {}) };
    if (include?.buyer) {
      const u = users.find((x) => x.id === o.buyerId);
      out.buyer = u ? { id: u.id, name: u.name, email: u.email } : null;
    }
    return out;
  };
  const hydrateDeliveryIssue = (issue: Row, include?: any) => {
    const out: Row = { ...issue };
    if (include?.messages) out.messages = sortRows(deliveryIssueMessages.filter(message => message.issueId === issue.id), { createdAt: 'asc' }).map(message => ({ ...message }));
    if (include?.order) {
      const order = orders.find(row => row.id === issue.orderId);
      out.order = order ? { ...order, items: orderItems.filter(item => item.orderId === order.id).map(item => ({ title: item.title })),
        buyer: { name: users.find(user => user.id === order.buyerId)?.name },
        seller: { storeName: profiles.find(profile => profile.id === order.sellerId)?.storeName, userId: profiles.find(profile => profile.id === order.sellerId)?.userId } } : null;
    }
    return out;
  };

  const getPath = (row: Row, key: string) => row[key];
  /** Avalia um subconjunto do `where` do Prisma: igualdade, in, contains, gte/lte, AND/OR e relação seller. */
  const matches = (row: Row, where: any): boolean => {
    if (!where) return true;
    return Object.entries(where).every(([key, cond]: [string, any]) => {
      if (key === 'AND') return (cond as any[]).every((c) => matches(row, c));
      if (key === 'OR') return (cond as any[]).some((c) => matches(row, c));
      if (key === 'watchSpec')
        return matches(
          watchSpecs.find((w) => w.listingId === row.id) ?? {},
          cond,
        );
      if (key === 'seller')
        return matches(profiles.find((p) => p.id === row.sellerId) ?? {}, cond);
      const v = getPath(row, key);
      if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
        if ('in' in cond && !cond.in.includes(v)) return false;
        if ('contains' in cond) {
          const hay = String(v ?? '').toLowerCase();
          if (!hay.includes(String(cond.contains).toLowerCase())) return false;
        }
        if ('gte' in cond && !(v >= cond.gte)) return false;
        if ('gt' in cond && !(v > cond.gt)) return false;
        if ('lte' in cond && !(v <= cond.lte)) return false;
        if ('not' in cond && v === cond.not) return false;
        if ('equals' in cond) {
          const same =
            cond.mode === 'insensitive'
              ? String(v).toLowerCase() === String(cond.equals).toLowerCase()
              : v === cond.equals;
          if (!same) return false;
        }
        return true;
      }
      return v === cond;
    });
  };
  const sortRows = (rows: Row[], orderBy: any) => {
    const list = Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : [];
    return [...rows].sort((a, b) => {
      for (const o of list) {
        const [k, dir] = Object.entries(o)[0] as [string, string];
        if (a[k] < b[k]) return dir === 'desc' ? 1 : -1;
        if (a[k] > b[k]) return dir === 'desc' ? -1 : 1;
      }
      return 0;
    });
  };
  const hydrateListing = (l: Row | undefined, include?: any) => {
    if (!l) return null;
    const out: Row = { ...l };
    if (include?.watchSpec)
      out.watchSpec = watchSpecs.find((w) => w.listingId === l.id) ?? null;
    if (include?.strapSpec)
      out.strapSpec = strapSpecs.find((w) => w.listingId === l.id) ?? null;
    if (include?.photos)
      out.photos = sortRows(
        photos.filter((x) => x.listingId === l.id),
        { position: 'asc' },
      );
    if (include?.reviewLogs)
      out.reviewLogs = sortRows(
        reviewLogs.filter((x) => x.listingId === l.id),
        { createdAt: 'asc' },
      );
    if (include?.seller) {
      const p = profiles.find((x) => x.id === l.sellerId);
      out.seller = p
        ? include.seller.include?.user
          ? { ...p, user: users.find((u) => u.id === p.userId) }
          : { ...p }
        : null;
    }
    return out;
  };

  const withProfile = (u: Row | undefined, include?: any) => {
    if (!u) return null;
    const out = { ...u };
    if (include?.sellerProfile) {
      out.sellerProfile = profiles.find((p) => p.userId === u.id) ?? null;
    }
    return out;
  };
  const withUser = (p: Row, include?: any) =>
    include?.user
      ? { ...p, user: users.find((u) => u.id === p.userId) }
      : { ...p };

  let txQueue: Promise<unknown> = Promise.resolve();
  const api: any = {
    users,
    profiles,
    listings,
    carts,
    orders,
    orderItems,
    coupons,
    shippingZones,
    deliveryIssues,
    deliveryIssueMessages,
    watchSpecs,
    photos,
    reviewLogs,
    $connect: async () => {},
    $disconnect: async () => {},
    /** Transação simulada: se a função lançar erro, todo o estado é restaurado. */
    $transaction: async (arg: any) => {
      if (Array.isArray(arg)) return Promise.all(arg);
      // Transações em fila (isolamento total), como num banco real sob conflito.
      const run = async () => {
        const snapshot = allStores().map((a) =>
          a.map((r) => structuredClone(r)),
        );
        try {
          return await arg(api);
        } catch (e) {
          allStores().forEach((a, i) => {
            a.splice(0, a.length, ...snapshot[i]);
          });
          throw e;
        }
      };
      const result = txQueue.then(run, run);
      txQueue = result.catch(() => undefined);
      return result;
    },
    user: {
      findUnique: async ({ where, include }: any) =>
        withProfile(
          users.find((u) =>
            where.email !== undefined
              ? u.email === where.email
              : u.id === where.id,
          ),
          include,
        ),
      create: async ({ data, include }: any) => {
        const { sellerProfile, ...rest } = data;
        if (users.some((u) => u.email === rest.email)) {
          throw Object.assign(new Error('Unique constraint'), {
            code: 'P2002',
          });
        }
        const user = { id: randomUUID(), createdAt: new Date(), ...rest };
        users.push(user);
        if (sellerProfile?.create) {
          profiles.push({
            id: randomUUID(),
            userId: user.id,
            rejectionReason: null,
            reviewedAt: null,
            createdAt: new Date(),
            ...sellerProfile.create,
          });
        }
        return withProfile(user, include);
      },
    },
    sellerProfile: {
      findUnique: async ({ where, include }: any) => {
        const p = profiles.find((x) =>
          where.id ? x.id === where.id : x.userId === where.userId,
        );
        return p ? withUser(p, include) : null;
      },
      findMany: async ({ where, include }: any = {}) =>
        profiles
          .filter((p) => !where?.status || p.status === where.status)
          .map((p) => withUser(p, include)),
      update: async ({ where, data }: any) => {
        const p = profiles.find((x) => x.id === where.id);
        if (!p) throw Object.assign(new Error('Not found'), { code: 'P2025' });
        Object.assign(p, data);
        return { ...p };
      },
    },
    listing: {
      create: async ({ data, include }: any) => {
        const { watchSpec, strapSpec, ...rest } = data;
        if (listings.some((l) => l.slug === rest.slug)) {
          throw Object.assign(new Error('Unique constraint'), {
            code: 'P2002',
          });
        }
        const now = new Date();
        const l = {
          id: randomUUID(),
          shippingCents: 0,
          stock: 1,
          status: 'DRAFT',
          rejectionReason: null,
          serialNumber: null,
          invoiceKey: null,
          hasPapers: false,
          originalityDeclared: false,
          verifiedOriginal: false,
          reviewedAt: null,
          reviewedById: null,
          createdAt: now,
          updatedAt: now,
          ...rest,
        };
        listings.push(l);
        if (watchSpec?.create)
          watchSpecs.push({ listingId: l.id, ...watchSpec.create });
        if (strapSpec?.create)
          strapSpecs.push({ listingId: l.id, ...strapSpec.create });
        return hydrateListing(l, include);
      },
      findFirst: async ({ where, include, orderBy }: any = {}) =>
        hydrateListing(
          sortRows(
            listings.filter((l) => matches(l, where)),
            orderBy,
          )[0],
          include,
        ),
      findUnique: async ({ where, include }: any) =>
        hydrateListing(
          listings.find((l) =>
            where.id ? l.id === where.id : l.slug === where.slug,
          ),
          include,
        ),
      findMany: async ({ where, include, orderBy, skip, take }: any = {}) => {
        const rows = sortRows(
          listings.filter((l) => matches(l, where)),
          orderBy,
        );
        const start = skip ?? 0;
        return rows
          .slice(start, take === undefined ? undefined : start + take)
          .map((l) => hydrateListing(l, include));
      },
      updateMany: async ({ where, data }: any) => {
        const rows = listings.filter((l) => matches(l, where));
        rows.forEach((l) => applyData(l, data));
        return { count: rows.length };
      },
      count: async ({ where }: any = {}) =>
        listings.filter((l) => matches(l, where)).length,
      update: async ({ where, data, include }: any) => {
        const l = listings.find((x) => x.id === where.id);
        if (!l) throw Object.assign(new Error('Not found'), { code: 'P2025' });
        const { watchSpec, strapSpec, reviewLogs: logs, ...rest } = data;
        Object.assign(l, rest, { updatedAt: new Date() });
        if (logs?.create)
          reviewLogs.push({
            id: randomUUID(),
            createdAt: new Date(),
            listingId: l.id,
            ...logs.create,
          });
        if (watchSpec?.update) {
          const w = watchSpecs.find((x) => x.listingId === l.id);
          if (w) Object.assign(w, watchSpec.update);
        }
        if (strapSpec?.update) {
          const w = strapSpecs.find((x) => x.listingId === l.id);
          if (w) Object.assign(w, strapSpec.update);
        }
        return hydrateListing(l, include);
      },
      delete: async ({ where }: any) => {
        const i = listings.findIndex((x) => x.id === where.id);
        if (i < 0)
          throw Object.assign(new Error('Not found'), { code: 'P2025' });
        const [gone] = listings.splice(i, 1);
        for (const arr of [watchSpecs, strapSpecs, photos, reviewLogs]) {
          for (let j = arr.length - 1; j >= 0; j--)
            if (arr[j].listingId === gone.id) arr.splice(j, 1);
        }
        return gone;
      },
    },
    cartItem: {
      findMany: async ({ where, include, orderBy }: any = {}) =>
        sortRows(
          carts.filter((c) => matches(c, where)),
          orderBy,
        ).map((c) => {
          const out: Row = { ...c };
          if (include?.listing)
            out.listing = hydrateListing(
              listings.find((l) => l.id === c.listingId),
              include.listing === true ? {} : include.listing.include,
            );
          return out;
        }),
      findUnique: async ({ where }: any) => {
        const k = where.userId_listingId;
        return (
          carts.find((c) =>
            k
              ? c.userId === k.userId && c.listingId === k.listingId
              : c.id === where.id,
          ) ?? null
        );
      },
      create: async ({ data }: any) => {
        if (
          carts.some(
            (c) => c.userId === data.userId && c.listingId === data.listingId,
          )
        )
          throw Object.assign(new Error('Unique constraint'), {
            code: 'P2002',
          });
        const c = { id: randomUUID(), createdAt: new Date(), ...data };
        carts.push(c);
        return { ...c };
      },
      update: async ({ where, data }: any) => {
        const k = where.userId_listingId;
        const c = carts.find((x) =>
          k
            ? x.userId === k.userId && x.listingId === k.listingId
            : x.id === where.id,
        );
        if (!c) throw Object.assign(new Error('Not found'), { code: 'P2025' });
        applyData(c, data);
        return { ...c };
      },
      deleteMany: async ({ where }: any = {}) => {
        let count = 0;
        for (let i = carts.length - 1; i >= 0; i--)
          if (matches(carts[i], where)) {
            carts.splice(i, 1);
            count++;
          }
        return { count };
      },
    },
    shippingZone: {
      findMany: async ({ where, orderBy }: any = {}) => sortRows(shippingZones.filter((z) => matches(z, where)), orderBy).map((z) => ({ ...z })),
      findFirst: async ({ where }: any) => shippingZones.find((z) => matches(z, where)) ?? null,
      create: async ({ data }: any) => { const zone = { id: randomUUID(), createdAt: new Date(), ...data }; shippingZones.push(zone); return { ...zone }; },
      deleteMany: async ({ where }: any) => { let count = 0; for (let i = shippingZones.length - 1; i >= 0; i--) if (matches(shippingZones[i], where)) { shippingZones.splice(i, 1); count++; } return { count }; },
    },
    deliveryIssue: {
      create: async ({ data }: any) => { if (deliveryIssues.some(issue => issue.orderId === data.orderId)) throw Object.assign(new Error('Unique constraint'), { code: 'P2002' }); const now = new Date(); const issue = { id: randomUUID(), status: 'WAITING_SELLER', createdAt: now, updatedAt: now, resolvedAt: null, ...data }; deliveryIssues.push(issue); return { ...issue }; },
      findUnique: async ({ where, include }: any) => { const issue = deliveryIssues.find(row => row.id === where.id); return issue ? hydrateDeliveryIssue(issue, include) : null; },
      findMany: async ({ where, include, orderBy }: any = {}) => sortRows(deliveryIssues.filter(issue => { const order = orders.find(row => row.id === issue.orderId); return matches(issue, { ...where, order: undefined }) && (!where?.order || matches(order ?? {}, where.order)); }), orderBy).map(issue => hydrateDeliveryIssue(issue, include)),
      updateMany: async ({ where, data }: any) => { const rows = deliveryIssues.filter(issue => matches(issue, where)); rows.forEach(issue => { applyData(issue, data); issue.updatedAt = new Date(); }); return { count: rows.length }; },
    },
    deliveryIssueMessage: {
      create: async ({ data }: any) => { const message = { id: randomUUID(), createdAt: new Date(), ...data }; deliveryIssueMessages.push(message); return { ...message }; },
    },
    order: {
      create: async ({ data, include }: any) => {
        const { items, ...rest } = data;
        const o = {
          id: randomUUID(),
          status: 'PENDING_PAYMENT',
          createdAt: new Date(),
          paidAt: null,
          shippedAt: null,
          trackingCode: null,
          saleInvoiceKey: null,
          deliveredAt: null,
          payoutReleaseAt: null,
          cancelledAt: null,
          cancelReason: null,
          complement: null,
          ...rest,
        };
        orders.push(o);
        for (const it of items?.create ?? [])
          orderItems.push({ id: randomUUID(), orderId: o.id, ...it });
        return hydrateOrder(o, include);
      },
      findMany: async ({ where, include, orderBy }: any = {}) =>
        sortRows(
          orders.filter((o) => matches(o, where)),
          orderBy,
        ).map((o) => hydrateOrder(o, include)),
      findFirst: async ({ where, include }: any = {}) =>
        hydrateOrder(
          orders.find((o) => matches(o, where)),
          include,
        ),
      update: async ({ where, data, include }: any) => {
        const o = orders.find((x) => x.id === where.id);
        if (!o) throw Object.assign(new Error('Not found'), { code: 'P2025' });
        applyData(o, data);
        return hydrateOrder(o, include);
      },
      updateMany: async ({ where, data }: any) => {
        const rows = orders.filter((o) => matches(o, where));
        rows.forEach((o) => applyData(o, data));
        return { count: rows.length };
      },
    },
    coupon: {
      findMany: async ({ orderBy }: any = {}) => sortRows(coupons, orderBy).map((c) => ({ ...c })),
      findUnique: async ({ where }: any) => coupons.find((c) => where.code !== undefined ? c.code === where.code : c.id === where.id) ?? null,
      create: async ({ data }: any) => {
        const c = { id: randomUUID(), createdAt: new Date(), updatedAt: new Date(), usedCount: 0, active: true, ...data };
        coupons.push(c);
        return { ...c };
      },
      update: async ({ where, data }: any) => {
        const c = coupons.find((x) => x.id === where.id);
        if (!c) throw Object.assign(new Error('Not found'), { code: 'P2025' });
        applyData(c, data);
        return { ...c };
      },
      updateMany: async ({ where, data }: any) => {
        const rows = coupons.filter((c) => matches(c, where));
        rows.forEach((c) => applyData(c, data));
        return { count: rows.length };
      },
    },
    orderItem: {
      count: async ({ where }: any = {}) =>
        orderItems.filter((i) => matches(i, where)).length,
    },
    listingPhoto: {
      create: async ({ data }: any) => {
        const p = { id: randomUUID(), createdAt: new Date(), ...data };
        photos.push(p);
        return { ...p };
      },
      count: async ({ where }: any = {}) =>
        photos.filter((p) => matches(p, where)).length,
      findFirst: async ({ where }: any = {}) =>
        photos.find((p) => matches(p, where)) ?? null,
      delete: async ({ where }: any) => {
        const i = photos.findIndex((x) => x.id === where.id);
        if (i < 0)
          throw Object.assign(new Error('Not found'), { code: 'P2025' });
        return photos.splice(i, 1)[0];
      },
    },
    listingReviewLog: {
      create: async ({ data }: any) => {
        const r = { id: randomUUID(), createdAt: new Date(), ...data };
        reviewLogs.push(r);
        return { ...r };
      },
    },
  };
  return api;
}
