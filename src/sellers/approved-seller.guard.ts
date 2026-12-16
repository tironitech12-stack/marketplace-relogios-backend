import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AuthUser } from '../auth/jwt.strategy';
import { PrismaService } from '../prisma/prisma.service';

/** Use depois de JwtAuthGuard nas rotas que só vendedores aprovados podem acessar. */
@Injectable()
export class ApprovedSellerGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<{ user: AuthUser }>();
    const profile = await this.prisma.sellerProfile.findUnique({
      where: { userId: user.id },
    });
    if (profile?.status !== 'APPROVED') {
      throw new ForbiddenException(profile?.status === 'SUSPENDED' ? 'Sua loja está suspensa' : 'Sua loja ainda não foi aprovada');
    }
    return true;
  }
}
