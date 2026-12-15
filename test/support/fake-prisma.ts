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

  return {
    users,
    profiles,
    listings,
    watchSpecs,
    photos,
    reviewLogs,
    $connect: async () => {},
    $disconnect: async () => {},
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
}
