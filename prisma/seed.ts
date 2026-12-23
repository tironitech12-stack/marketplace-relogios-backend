import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { prismaAdapter } from '../src/prisma/prisma-adapter';
import { seedAdmin } from '../src/prisma/seed-admin';

const prisma = new PrismaClient({ adapter: prismaAdapter() });

seedAdmin(prisma, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD)
  .then(() => console.log('Admin pronto.'))
  .catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
