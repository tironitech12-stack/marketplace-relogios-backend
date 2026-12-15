import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedAdmin } from '../src/prisma/seed-admin';

const prisma = new PrismaClient();

seedAdmin(prisma, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD)
  .then(() => console.log('Admin pronto.'))
  .catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
