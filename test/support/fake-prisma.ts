/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomUUID } from 'crypto';

type Row = Record<string, any>;

/** Banco em memória com o mesmo formato de uso do PrismaService, só para testes. */
export function createFakePrisma() {
  const users: Row[] = [];
  const profiles: Row[] = [];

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
  };
}
