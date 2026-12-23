import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';

export function prismaAdapter(): PrismaPg {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL não configurada');
  return new PrismaPg({ connectionString, max: 5, connectionTimeoutMillis: 5_000 });
}
