import type { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

/** Cria o primeiro admin. Se o e-mail já existir, não altera nada. */
export async function seedAdmin(
  prisma: Pick<PrismaClient, 'user'>,
  email: string | undefined,
  password: string | undefined,
): Promise<void> {
  if (!email) throw new Error('Defina ADMIN_EMAIL no .env para criar o admin');
  if (!password)
    throw new Error('Defina ADMIN_PASSWORD no .env para criar o admin');
  if (password.length < 8)
    throw new Error('ADMIN_PASSWORD deve ter pelo menos 8 caracteres');

  const normalized = email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({
    where: { email: normalized },
  });
  if (existing) return;

  await prisma.user.create({
    data: {
      name: 'Administrador',
      email: normalized,
      passwordHash: await bcrypt.hash(password, 10),
      role: 'ADMIN',
    },
  });
}
