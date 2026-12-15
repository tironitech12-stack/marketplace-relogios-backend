import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};
export type AuthResult = { accessToken: string; user: PublicUser };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResult> {
    const email = dto.email.trim().toLowerCase();
    if (dto.role === 'SELLER' && !dto.seller) {
      throw new BadRequestException(
        'Dados da loja são obrigatórios para vendedores',
      );
    }
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('Este e-mail já está cadastrado');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    try {
      const user = await this.prisma.user.create({
        data: {
          name: dto.name.trim(),
          email,
          passwordHash,
          role: dto.role,
          ...(dto.role === 'SELLER' && dto.seller
            ? {
                sellerProfile: {
                  create: { ...dto.seller, status: 'PENDING' as const },
                },
              }
            : {}),
        },
      });
      return await this.issue(user);
    } catch (e) {
      // duas requisições simultâneas com o mesmo e-mail
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException('Este e-mail já está cadastrado');
      }
      throw e;
    }
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });
    const ok = user
      ? await bcrypt.compare(dto.password, user.passwordHash)
      : false;
    if (!user || !ok)
      throw new UnauthorizedException('E-mail ou senha inválidos');
    return this.issue(user);
  }

  async me(id: string): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new UnauthorizedException();
    return this.toPublic(user);
  }

  private toPublic(user: PublicUser): PublicUser {
    return { id: user.id, name: user.name, email: user.email, role: user.role };
  }

  private async issue(user: PublicUser): Promise<AuthResult> {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
    });
    return { accessToken, user: this.toPublic(user) };
  }
}
